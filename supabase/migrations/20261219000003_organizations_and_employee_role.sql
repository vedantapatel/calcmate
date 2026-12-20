-- ============================================================================
-- Organizations, Dual-Password Onboarding & Employee Role Isolation
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_code TEXT NOT NULL UNIQUE,
  org_name TEXT NOT NULL,
  joining_password_hash TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id);

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_role_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_role_check
  CHECK (role IN ('admin', 'operator', 'viewer', 'employee'));

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id);

CREATE INDEX IF NOT EXISTS idx_employees_user_id ON public.employees (user_id);

-- Organizations RLS: active users can read their own organization (never exposing hash via client select; use view/columns or admin-only)
CREATE POLICY "Users can read own organization"
  ON public.organizations FOR SELECT
  TO authenticated
  USING (
    id = (SELECT organization_id FROM public.user_profiles WHERE id = (SELECT auth.uid()) AND status = 'active')
  );

-- Update employees SELECT policy so 'employee' role only sees their own record
DROP POLICY IF EXISTS "Active users can read employees" ON public.employees;
CREATE POLICY "Role-based read employees"
  ON public.employees FOR SELECT
  TO authenticated
  USING (
    (public.current_user_role() IN ('admin', 'operator', 'viewer'))
    OR (public.current_user_role() = 'employee' AND user_id = (SELECT auth.uid()))
  );

-- Update issue_transactions SELECT policy so 'employee' role only sees their own issues
DROP POLICY IF EXISTS "Active users can read issue_transactions" ON public.issue_transactions;
CREATE POLICY "Role-based read issue_transactions"
  ON public.issue_transactions FOR SELECT
  TO authenticated
  USING (
    (public.current_user_role() IN ('admin', 'operator', 'viewer'))
    OR (
      public.current_user_role() = 'employee'
      AND employee_id IN (SELECT id FROM public.employees WHERE user_id = (SELECT auth.uid()))
    )
  );

-- Update return_transactions SELECT policy so 'employee' role only sees their own returns
DROP POLICY IF EXISTS "Active users can read return_transactions" ON public.return_transactions;
CREATE POLICY "Role-based read return_transactions"
  ON public.return_transactions FOR SELECT
  TO authenticated
  USING (
    (public.current_user_role() IN ('admin', 'operator', 'viewer'))
    OR (
      public.current_user_role() = 'employee'
      AND employee_id IN (SELECT id FROM public.employees WHERE user_id = (SELECT auth.uid()))
    )
  );

-- Create Organisation + Promote Caller to Admin
CREATE OR REPLACE FUNCTION public.create_organisation_and_admin(
  p_org_name TEXT,
  p_org_code TEXT,
  p_joining_password TEXT,
  p_display_name TEXT
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_code TEXT := UPPER(REGEXP_REPLACE(TRIM(p_org_code), '[^A-Za-z0-9_-]', '', 'g'));
  v_org public.organizations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF LENGTH(TRIM(COALESCE(p_org_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Organisation name is required';
  END IF;

  IF LENGTH(v_code) < 2 THEN
    RAISE EXCEPTION 'Organisation code must be at least 2 characters';
  END IF;

  IF LENGTH(COALESCE(p_joining_password, '')) < 6 THEN
    RAISE EXCEPTION 'Organisation joining password must be at least 6 characters';
  END IF;

  IF EXISTS (SELECT 1 FROM public.organizations WHERE org_code = v_code) THEN
    RAISE EXCEPTION 'Organisation code "%" is already taken', v_code;
  END IF;

  INSERT INTO public.organizations (
    org_code, org_name, joining_password_hash, created_by
  ) VALUES (
    v_code,
    TRIM(p_org_name),
    crypt(p_joining_password, gen_salt('bf')),
    v_uid
  )
  RETURNING * INTO v_org;

  UPDATE public.user_profiles
  SET role = 'admin',
      organization_id = v_org.id,
      display_name = COALESCE(NULLIF(TRIM(p_display_name), ''), display_name),
      status = 'active'
  WHERE id = v_uid;

  UPDATE public.app_settings
  SET business_name = TRIM(p_org_name),
      updated_by = v_uid
  WHERE id = 1;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values
  ) VALUES (
    v_uid,
    COALESCE(NULLIF(TRIM(p_display_name), ''), 'Admin'),
    'organization.created',
    'organization',
    v_org.id::TEXT,
    jsonb_build_object('org_code', v_org.org_code, 'org_name', v_org.org_name)
  );

  RETURN v_org;
END;
$$;

-- Join Organisation as Employee (verifies Organisation Joining Password)
CREATE OR REPLACE FUNCTION public.join_organisation_as_employee(
  p_org_code TEXT,
  p_joining_password TEXT,
  p_display_name TEXT,
  p_phone TEXT DEFAULT NULL
)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_code TEXT := UPPER(TRIM(COALESCE(p_org_code, '')));
  v_org public.organizations;
  v_emp public.employees;
  v_emp_code TEXT;
  v_name TEXT := TRIM(COALESCE(p_display_name, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF LENGTH(v_name) < 2 THEN
    RAISE EXCEPTION 'Employee full name is required';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE org_code = v_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organisation code "%" not found', v_code;
  END IF;

  IF v_org.joining_password_hash IS NULL OR crypt(p_joining_password, v_org.joining_password_hash) <> v_org.joining_password_hash THEN
    RAISE EXCEPTION 'Invalid organisation joining password';
  END IF;

  UPDATE public.user_profiles
  SET role = 'employee',
      organization_id = v_org.id,
      display_name = v_name,
      status = 'active'
  WHERE id = v_uid;

  SELECT * INTO v_emp FROM public.employees WHERE user_id = v_uid;
  IF NOT FOUND THEN
    v_emp_code := 'EMP-' || UPPER(SUBSTRING(REPLACE(v_uid::TEXT, '-', ''), 1, 6));
    INSERT INTO public.employees (
      employee_code, full_name, phone, status, user_id, organization_id, created_by
    ) VALUES (
      v_emp_code,
      v_name,
      NULLIF(TRIM(p_phone), ''),
      'active',
      v_uid,
      v_org.id,
      v_uid
    )
    RETURNING * INTO v_emp;
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values
  ) VALUES (
    v_uid,
    v_name,
    'employee.joined_organization',
    'employee',
    v_emp.id::TEXT,
    jsonb_build_object('org_code', v_org.org_code, 'employee_code', v_emp.employee_code)
  );

  RETURN v_emp;
END;
$$;

-- Admin: update organisation joining password
CREATE OR REPLACE FUNCTION public.update_organisation_joining_password(
  p_new_joining_password TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_org_id UUID;
BEGIN
  SELECT role, organization_id INTO v_role, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can change the joining password';
  END IF;

  IF LENGTH(COALESCE(p_new_joining_password, '')) < 6 THEN
    RAISE EXCEPTION 'Joining password must be at least 6 characters';
  END IF;

  UPDATE public.organizations
  SET joining_password_hash = crypt(p_new_joining_password, gen_salt('bf'))
  WHERE id = v_org_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organisation_and_admin(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organisation_and_admin(TEXT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.join_organisation_as_employee(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_organisation_as_employee(TEXT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.update_organisation_joining_password(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_organisation_joining_password(TEXT) TO authenticated;

-- Enforce case-insensitive uniqueness on organisation names/codes,
-- pipe codes/names, and employee codes/names/phones.

CREATE UNIQUE INDEX IF NOT EXISTS uq_org_name_ci
  ON public.organizations (LOWER(TRIM(org_name)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_org_code_ci
  ON public.organizations (LOWER(TRIM(org_code)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_pipe_code_ci
  ON public.pipe_specifications (LOWER(TRIM(pipe_code)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_pipe_name_ci
  ON public.pipe_specifications (LOWER(TRIM(pipe_name)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_code_ci
  ON public.employees (LOWER(TRIM(employee_code)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_name_ci
  ON public.employees (LOWER(TRIM(full_name)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_phone_ci
  ON public.employees (TRIM(phone))
  WHERE phone IS NOT NULL AND TRIM(phone) <> '';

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
  v_name TEXT := TRIM(COALESCE(p_org_name, ''));
  v_org public.organizations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF LENGTH(v_name) < 2 THEN
    RAISE EXCEPTION 'Organisation name is required';
  END IF;

  IF LENGTH(v_code) < 2 THEN
    RAISE EXCEPTION 'Organisation code must be at least 2 characters';
  END IF;

  IF LENGTH(COALESCE(p_joining_password, '')) < 6 THEN
    RAISE EXCEPTION 'Organisation joining password must be at least 6 characters';
  END IF;

  IF EXISTS (SELECT 1 FROM public.organizations WHERE LOWER(TRIM(org_name)) = LOWER(v_name)) THEN
    RAISE EXCEPTION 'An organisation with the name "%" already exists', v_name;
  END IF;

  IF EXISTS (SELECT 1 FROM public.organizations WHERE LOWER(TRIM(org_code)) = LOWER(v_code)) THEN
    RAISE EXCEPTION 'Organisation code "%" is already taken', v_code;
  END IF;

  INSERT INTO public.organizations (
    org_code, org_name, joining_password_hash, created_by
  ) VALUES (
    v_code,
    v_name,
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
  SET business_name = v_name,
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
  v_phone TEXT := NULLIF(TRIM(p_phone), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF LENGTH(v_name) < 2 THEN
    RAISE EXCEPTION 'Employee full name is required';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE LOWER(TRIM(org_code)) = LOWER(v_code);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organisation code "%" not found', v_code;
  END IF;

  IF v_org.joining_password_hash IS NULL OR crypt(p_joining_password, v_org.joining_password_hash) <> v_org.joining_password_hash THEN
    RAISE EXCEPTION 'Invalid organisation joining password';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.employees
    WHERE LOWER(TRIM(full_name)) = LOWER(v_name) AND user_id IS DISTINCT FROM v_uid
  ) THEN
    RAISE EXCEPTION 'An employee with the name "%" already exists', v_name;
  END IF;

  IF v_phone IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.employees
    WHERE TRIM(phone) = v_phone AND user_id IS DISTINCT FROM v_uid
  ) THEN
    RAISE EXCEPTION 'An employee with phone number "%" already exists', v_phone;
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
      v_phone,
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

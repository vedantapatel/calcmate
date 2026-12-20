-- ============================================================================
-- Strict Multi-Tenant Organization Isolation (Schema, Backfill, Indexes, RLS)
-- ============================================================================

-- 1. Helper: current user's active organization_id
CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id
  FROM public.user_profiles
  WHERE id = (SELECT auth.uid())
    AND status = 'active'
$$;

REVOKE ALL ON FUNCTION public.current_user_org_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_org_id() TO authenticated;

-- 2. Add organization_id to app_settings and allow per-organization rows
ALTER TABLE public.app_settings DROP CONSTRAINT IF EXISTS app_settings_id_check;
CREATE SEQUENCE IF NOT EXISTS public.app_settings_id_seq;
SELECT setval('public.app_settings_id_seq', COALESCE((SELECT MAX(id) FROM public.app_settings), 1));
ALTER TABLE public.app_settings
  ALTER COLUMN id SET DEFAULT nextval('public.app_settings_id_seq');

ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS organization_id UUID UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE;

-- 3. Add organization_id to all tenant data tables
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.pipe_specifications
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.pipe_calibration_revisions
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.sites
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.issue_transactions
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.return_transactions
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.employees
  ALTER COLUMN organization_id SET DEFAULT public.current_user_org_id();
ALTER TABLE public.pipe_specifications
  ALTER COLUMN organization_id SET DEFAULT public.current_user_org_id();
ALTER TABLE public.pipe_calibration_revisions
  ALTER COLUMN organization_id SET DEFAULT public.current_user_org_id();
ALTER TABLE public.sites
  ALTER COLUMN organization_id SET DEFAULT public.current_user_org_id();
ALTER TABLE public.issue_transactions
  ALTER COLUMN organization_id SET DEFAULT public.current_user_org_id();
ALTER TABLE public.return_transactions
  ALTER COLUMN organization_id SET DEFAULT public.current_user_org_id();
ALTER TABLE public.audit_logs
  ALTER COLUMN organization_id SET DEFAULT public.current_user_org_id();

-- 4. Backfill existing records cleanly to their creator's organization (or earliest org)
DO $$
DECLARE
  v_default_org_id UUID;
BEGIN
  SELECT id INTO v_default_org_id
  FROM public.organizations
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_default_org_id IS NOT NULL THEN
    UPDATE public.app_settings
    SET organization_id = v_default_org_id
    WHERE id = 1 AND organization_id IS NULL;

    INSERT INTO public.app_settings (organization_id, business_name, updated_by)
    SELECT o.id, o.org_name, o.created_by
    FROM public.organizations o
    WHERE NOT EXISTS (
      SELECT 1 FROM public.app_settings s WHERE s.organization_id = o.id
    );

    UPDATE public.employees e
    SET organization_id = COALESCE(
      (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = e.created_by),
      (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = e.user_id),
      v_default_org_id
    )
    WHERE e.organization_id IS NULL;

    UPDATE public.pipe_specifications p
    SET organization_id = COALESCE(
      (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = p.created_by),
      v_default_org_id
    )
    WHERE p.organization_id IS NULL;

    UPDATE public.pipe_calibration_revisions c
    SET organization_id = COALESCE(
      (SELECT p.organization_id FROM public.pipe_specifications p WHERE p.id = c.pipe_specification_id),
      v_default_org_id
    )
    WHERE c.organization_id IS NULL;

    UPDATE public.sites s
    SET organization_id = COALESCE(
      (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = s.created_by),
      v_default_org_id
    )
    WHERE s.organization_id IS NULL;

    UPDATE public.issue_transactions i
    SET organization_id = COALESCE(
      (SELECT e.organization_id FROM public.employees e WHERE e.id = i.employee_id),
      (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = i.created_by),
      v_default_org_id
    )
    WHERE i.organization_id IS NULL;

    UPDATE public.return_transactions r
    SET organization_id = COALESCE(
      (SELECT i.organization_id FROM public.issue_transactions i WHERE i.id = r.issue_transaction_id),
      (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = r.created_by),
      v_default_org_id
    )
    WHERE r.organization_id IS NULL;

    UPDATE public.audit_logs a
    SET organization_id = COALESCE(
      (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = a.actor_user_id),
      v_default_org_id
    )
    WHERE a.organization_id IS NULL;
  END IF;
END $$;

-- 5. Indexes for organization_id
CREATE INDEX IF NOT EXISTS idx_employees_org ON public.employees (organization_id);
CREATE INDEX IF NOT EXISTS idx_pipes_org ON public.pipe_specifications (organization_id);
CREATE INDEX IF NOT EXISTS idx_calibrations_org ON public.pipe_calibration_revisions (organization_id);
CREATE INDEX IF NOT EXISTS idx_sites_org ON public.sites (organization_id);
CREATE INDEX IF NOT EXISTS idx_issues_org_created ON public.issue_transactions (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_returns_org_created ON public.return_transactions (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created ON public.audit_logs (organization_id, created_at DESC);

-- 6. Scope uniqueness constraints per organization_id
DROP INDEX IF EXISTS public.uq_pipe_code_ci;
DROP INDEX IF EXISTS public.uq_pipe_name_ci;
DROP INDEX IF EXISTS public.uq_employee_code_ci;
DROP INDEX IF EXISTS public.uq_employee_name_ci;
DROP INDEX IF EXISTS public.uq_employee_phone_ci;
ALTER TABLE public.sites DROP CONSTRAINT IF EXISTS sites_site_name_key;
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_employee_code_key;
ALTER TABLE public.pipe_specifications DROP CONSTRAINT IF EXISTS pipe_specifications_pipe_code_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pipe_org_code_ci
  ON public.pipe_specifications (organization_id, LOWER(TRIM(pipe_code)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_pipe_org_name_ci
  ON public.pipe_specifications (organization_id, LOWER(TRIM(pipe_name)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_org_code_ci
  ON public.employees (organization_id, LOWER(TRIM(employee_code)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_org_name_ci
  ON public.employees (organization_id, LOWER(TRIM(full_name)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_org_phone_ci
  ON public.employees (organization_id, TRIM(phone))
  WHERE phone IS NOT NULL AND TRIM(phone) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_sites_org_name_ci
  ON public.sites (organization_id, LOWER(TRIM(site_name)));

-- 7. Strict Organization-Scoped RLS Policies
DROP POLICY IF EXISTS "Users can read own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can read all profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can update profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Active users can read profiles" ON public.user_profiles;
CREATE POLICY "Org-scoped read user_profiles"
  ON public.user_profiles FOR SELECT
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (
      organization_id IS NOT NULL
      AND organization_id = public.current_user_org_id()
      AND public.current_user_role() IN ('admin', 'operator', 'viewer')
    )
  );

CREATE POLICY "Org-scoped update user_profiles"
  ON public.user_profiles FOR UPDATE
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (
      organization_id IS NOT NULL
      AND organization_id = public.current_user_org_id()
      AND public.current_user_role() = 'admin'
    )
  )
  WITH CHECK (
    id = (SELECT auth.uid())
    OR (
      organization_id IS NOT NULL
      AND organization_id = public.current_user_org_id()
      AND public.current_user_role() = 'admin'
    )
  );

DROP POLICY IF EXISTS "Anyone authenticated can read app_settings" ON public.app_settings;
DROP POLICY IF EXISTS "Active users can read app_settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins can update app_settings" ON public.app_settings;
CREATE POLICY "Org-scoped read app_settings"
  ON public.app_settings FOR SELECT
  TO authenticated
  USING (
    organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
  );

CREATE POLICY "Org-scoped insert app_settings"
  ON public.app_settings FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  );

CREATE POLICY "Org-scoped update app_settings"
  ON public.app_settings FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "Role-based read employees" ON public.employees;
DROP POLICY IF EXISTS "Admins and operators can manage employees" ON public.employees;
DROP POLICY IF EXISTS "Admins and operators can insert employees" ON public.employees;
DROP POLICY IF EXISTS "Admins and operators can update employees" ON public.employees;
CREATE POLICY "Org-scoped read employees"
  ON public.employees FOR SELECT
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() IN ('admin', 'operator', 'viewer')
      OR (public.current_user_role() = 'employee' AND user_id = (SELECT auth.uid()))
    )
  );

CREATE POLICY "Org-scoped insert employees"
  ON public.employees FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  );

CREATE POLICY "Org-scoped update employees"
  ON public.employees FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  );

DROP POLICY IF EXISTS "Active users can read pipe_specifications" ON public.pipe_specifications;
DROP POLICY IF EXISTS "Admins can insert pipe_specifications" ON public.pipe_specifications;
DROP POLICY IF EXISTS "Admins can update pipe_specifications" ON public.pipe_specifications;
DROP POLICY IF EXISTS "Admins can manage pipe_specifications" ON public.pipe_specifications;
CREATE POLICY "Org-scoped read pipe_specifications"
  ON public.pipe_specifications FOR SELECT
  TO authenticated
  USING (organization_id = public.current_user_org_id());

CREATE POLICY "Org-scoped insert pipe_specifications"
  ON public.pipe_specifications FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  );

CREATE POLICY "Org-scoped update pipe_specifications"
  ON public.pipe_specifications FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "Active users can read pipe_calibration_revisions" ON public.pipe_calibration_revisions;
DROP POLICY IF EXISTS "Admins can manage pipe_calibration_revisions" ON public.pipe_calibration_revisions;
CREATE POLICY "Org-scoped read pipe_calibration_revisions"
  ON public.pipe_calibration_revisions FOR SELECT
  TO authenticated
  USING (organization_id = public.current_user_org_id());

CREATE POLICY "Org-scoped insert pipe_calibration_revisions"
  ON public.pipe_calibration_revisions FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  );

CREATE POLICY "Org-scoped update pipe_calibration_revisions"
  ON public.pipe_calibration_revisions FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "Authenticated users can read sites" ON public.sites;
DROP POLICY IF EXISTS "Admins and operators can insert sites" ON public.sites;
DROP POLICY IF EXISTS "Admins and operators can update sites" ON public.sites;
CREATE POLICY "Org-scoped read sites"
  ON public.sites FOR SELECT
  TO authenticated
  USING (organization_id = public.current_user_org_id());

CREATE POLICY "Org-scoped insert sites"
  ON public.sites FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  );

CREATE POLICY "Org-scoped update sites"
  ON public.sites FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  );

DROP POLICY IF EXISTS "Role-based read issue_transactions" ON public.issue_transactions;
DROP POLICY IF EXISTS "Admins and operators can insert issue_transactions" ON public.issue_transactions;
DROP POLICY IF EXISTS "Admins and operators can update issue_transactions" ON public.issue_transactions;
CREATE POLICY "Org-scoped read issue_transactions"
  ON public.issue_transactions FOR SELECT
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() IN ('admin', 'operator', 'viewer')
      OR (
        public.current_user_role() = 'employee'
        AND employee_id IN (
          SELECT id FROM public.employees
          WHERE user_id = (SELECT auth.uid())
            AND organization_id = public.current_user_org_id()
        )
      )
    )
  );

CREATE POLICY "Org-scoped insert issue_transactions"
  ON public.issue_transactions FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  );

CREATE POLICY "Org-scoped update issue_transactions"
  ON public.issue_transactions FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  );

DROP POLICY IF EXISTS "Role-based read return_transactions" ON public.return_transactions;
DROP POLICY IF EXISTS "Admins and operators can insert return_transactions" ON public.return_transactions;
DROP POLICY IF EXISTS "Admins and operators can update return_transactions" ON public.return_transactions;
CREATE POLICY "Org-scoped read return_transactions"
  ON public.return_transactions FOR SELECT
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() IN ('admin', 'operator', 'viewer')
      OR (
        public.current_user_role() = 'employee'
        AND employee_id IN (
          SELECT id FROM public.employees
          WHERE user_id = (SELECT auth.uid())
            AND organization_id = public.current_user_org_id()
        )
      )
    )
  );

CREATE POLICY "Org-scoped insert return_transactions"
  ON public.return_transactions FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  );

CREATE POLICY "Org-scoped update return_transactions"
  ON public.return_transactions FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() IN ('admin', 'operator')
  );

DROP POLICY IF EXISTS "Admins can read audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Active users can insert audit_logs" ON public.audit_logs;
CREATE POLICY "Org-scoped read audit_logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND public.current_user_role() = 'admin'
  );

CREATE POLICY "Org-scoped insert audit_logs"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND actor_user_id = (SELECT auth.uid())
  );

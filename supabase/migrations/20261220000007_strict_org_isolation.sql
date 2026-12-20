-- ============================================================================
-- Strict Per-Organisation Multi-Tenant Isolation
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id FROM public.user_profiles
  WHERE id = (SELECT auth.uid())
    AND status = 'active'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_user_org_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_org_id() TO authenticated;

-- 1. user_profiles: Admins only see & update users in their OWN organisation
DROP POLICY IF EXISTS "Users can view own profile and admins view all" ON public.user_profiles;
CREATE POLICY "Users view own profile or org admins view org users"
  ON public.user_profiles FOR SELECT
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (
      public.current_user_role() = 'admin'
      AND organization_id IS NOT NULL
      AND organization_id = public.current_user_org_id()
    )
  );

DROP POLICY IF EXISTS "Admins can update user_profiles" ON public.user_profiles;
CREATE POLICY "Org admins can update own org user_profiles"
  ON public.user_profiles FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    AND organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    AND organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
  );

-- 2. employees: default organization_id + strict org RLS
ALTER TABLE public.employees
  ALTER COLUMN organization_id SET DEFAULT public.current_user_org_id();

UPDATE public.employees e
SET organization_id = COALESCE(
  (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = e.user_id),
  (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = e.created_by)
)
WHERE e.organization_id IS NULL;

DROP POLICY IF EXISTS "Role-based read employees" ON public.employees;
CREATE POLICY "Org-scoped read employees"
  ON public.employees FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('admin', 'operator', 'viewer')
      AND organization_id = public.current_user_org_id()
    )
    OR (
      public.current_user_role() = 'employee'
      AND user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Admins and operators can insert employees" ON public.employees;
CREATE POLICY "Org admins and operators can insert employees"
  ON public.employees FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('admin', 'operator')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "Admins and operators can update employees" ON public.employees;
CREATE POLICY "Org admins and operators can update employees"
  ON public.employees FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() IN ('admin', 'operator')
    AND organization_id = public.current_user_org_id()
  )
  WITH CHECK (
    public.current_user_role() IN ('admin', 'operator')
    AND organization_id = public.current_user_org_id()
  );

-- 3. pipe_specifications & pipe_calibration_revisions: org-scoped
ALTER TABLE public.pipe_specifications
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) DEFAULT public.current_user_org_id();

UPDATE public.pipe_specifications p
SET organization_id = (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = p.created_by)
WHERE p.organization_id IS NULL AND p.created_by IS NOT NULL;

DROP POLICY IF EXISTS "Active users can read pipe_specifications" ON public.pipe_specifications;
CREATE POLICY "Org users can read pipe_specifications"
  ON public.pipe_specifications FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND (organization_id IS NULL OR organization_id = public.current_user_org_id())
  );

DROP POLICY IF EXISTS "Admins can insert pipe_specifications" ON public.pipe_specifications;
CREATE POLICY "Org admins can insert pipe_specifications"
  ON public.pipe_specifications FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'admin'
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "Admins can update pipe_specifications" ON public.pipe_specifications;
CREATE POLICY "Org admins can update pipe_specifications"
  ON public.pipe_specifications FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    AND organization_id = public.current_user_org_id()
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "Active users can read pipe_calibration_revisions" ON public.pipe_calibration_revisions;
CREATE POLICY "Org users can read pipe_calibration_revisions"
  ON public.pipe_calibration_revisions FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.pipe_specifications p
      WHERE p.id = pipe_specification_id
        AND (p.organization_id IS NULL OR p.organization_id = public.current_user_org_id())
    )
  );

-- 4. issue_transactions, return_transactions, audit_logs: org-scoped
ALTER TABLE public.issue_transactions
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) DEFAULT public.current_user_org_id();

ALTER TABLE public.return_transactions
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) DEFAULT public.current_user_org_id();

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) DEFAULT public.current_user_org_id();

UPDATE public.issue_transactions i
SET organization_id = (SELECT e.organization_id FROM public.employees e WHERE e.id = i.employee_id)
WHERE i.organization_id IS NULL;

UPDATE public.return_transactions r
SET organization_id = (SELECT e.organization_id FROM public.employees e WHERE e.id = r.employee_id)
WHERE r.organization_id IS NULL;

UPDATE public.audit_logs a
SET organization_id = (SELECT up.organization_id FROM public.user_profiles up WHERE up.id = a.actor_user_id)
WHERE a.organization_id IS NULL AND a.actor_user_id IS NOT NULL;

DROP POLICY IF EXISTS "Role-based read issue_transactions" ON public.issue_transactions;
CREATE POLICY "Org-scoped read issue_transactions"
  ON public.issue_transactions FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('admin', 'operator', 'viewer')
      AND organization_id = public.current_user_org_id()
    )
    OR (
      public.current_user_role() = 'employee'
      AND employee_id IN (SELECT id FROM public.employees WHERE user_id = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Role-based read return_transactions" ON public.return_transactions;
CREATE POLICY "Org-scoped read return_transactions"
  ON public.return_transactions FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('admin', 'operator', 'viewer')
      AND organization_id = public.current_user_org_id()
    )
    OR (
      public.current_user_role() = 'employee'
      AND employee_id IN (SELECT id FROM public.employees WHERE user_id = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Admins can read audit_logs" ON public.audit_logs;
CREATE POLICY "Org admins can read audit_logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    AND organization_id = public.current_user_org_id()
  );

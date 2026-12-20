-- Employee self-service material return requests with admin verify/reject workflow
CREATE TABLE IF NOT EXISTS public.employee_return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid DEFAULT public.current_user_org_id() REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  issue_transaction_id uuid NOT NULL REFERENCES public.issue_transactions(id) ON DELETE CASCADE,
  site_name text NOT NULL,
  pipe_specification_id uuid NOT NULL REFERENCES public.pipe_specifications(id) ON DELETE CASCADE,
  pipe_code_snapshot text NOT NULL,
  pipe_name_snapshot text NOT NULL,
  grams_per_foot_snapshot numeric(12, 4) NOT NULL,
  original_input_unit text NOT NULL CHECK (original_input_unit IN ('g', 'kg')),
  requested_weight_g numeric(12, 4) NOT NULL CHECK (requested_weight_g > 0),
  requested_length_ft numeric(12, 4) NOT NULL CHECK (requested_length_ft > 0),
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  rejection_reason text,
  return_transaction_id uuid REFERENCES public.return_transactions(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_return_requests_org_site
  ON public.employee_return_requests(organization_id, site_name);

CREATE INDEX IF NOT EXISTS idx_employee_return_requests_employee
  ON public.employee_return_requests(employee_id, status);

ALTER TABLE public.employee_return_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org staff and own employee view return requests" ON public.employee_return_requests;
CREATE POLICY "Org staff and own employee view return requests"
  ON public.employee_return_requests FOR SELECT
  TO authenticated
  USING (
    organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() IN ('admin', 'operator', 'viewer')
      OR employee_id IN (
        SELECT id FROM public.employees WHERE user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Employees and staff insert return requests" ON public.employee_return_requests;
CREATE POLICY "Employees and staff insert return requests"
  ON public.employee_return_requests FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() IN ('admin', 'operator')
      OR employee_id IN (
        SELECT id FROM public.employees WHERE user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Admins and operators review return requests" ON public.employee_return_requests;
CREATE POLICY "Admins and operators review return requests"
  ON public.employee_return_requests FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() IN ('admin', 'operator')
    AND organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
  )
  WITH CHECK (
    public.current_user_role() IN ('admin', 'operator')
    AND organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
  );

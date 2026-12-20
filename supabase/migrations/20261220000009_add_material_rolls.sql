-- Add per-material rolls for roll-wise stock tracking and auto-deduction
CREATE TABLE IF NOT EXISTS public.material_rolls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pipe_specification_id uuid NOT NULL REFERENCES public.pipe_specifications(id) ON DELETE CASCADE,
  organization_id uuid DEFAULT public.current_user_org_id() REFERENCES public.organizations(id) ON DELETE CASCADE,
  roll_name text NOT NULL,
  initial_weight_g numeric(12, 4),
  initial_length_ft numeric(12, 4),
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_material_rolls_pipe_id
  ON public.material_rolls(pipe_specification_id);

ALTER TABLE public.material_rolls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view material_rolls" ON public.material_rolls;
CREATE POLICY "Org members can view material_rolls"
  ON public.material_rolls FOR SELECT
  TO authenticated
  USING (
    organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "Org admins can manage material_rolls" ON public.material_rolls;
CREATE POLICY "Org admins can manage material_rolls"
  ON public.material_rolls FOR ALL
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

-- Link issue transactions to a specific roll when selected
ALTER TABLE public.issue_transactions
  ADD COLUMN IF NOT EXISTS roll_id uuid REFERENCES public.material_rolls(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS roll_name_snapshot text;

CREATE INDEX IF NOT EXISTS idx_issue_transactions_roll_id
  ON public.issue_transactions(roll_id);

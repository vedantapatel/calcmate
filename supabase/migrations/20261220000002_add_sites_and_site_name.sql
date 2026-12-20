-- Create sites table and add compulsory site_name support to issue_transactions
CREATE TABLE IF NOT EXISTS public.sites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_name TEXT NOT NULL UNIQUE,
  location TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read sites" ON public.sites;
CREATE POLICY "Authenticated users can read sites"
  ON public.sites
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins and operators can insert sites" ON public.sites;
CREATE POLICY "Admins and operators can insert sites"
  ON public.sites
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = (SELECT auth.uid())
        AND status = 'active'
        AND role IN ('admin', 'operator')
    )
  );

DROP POLICY IF EXISTS "Admins and operators can update sites" ON public.sites;
CREATE POLICY "Admins and operators can update sites"
  ON public.sites
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = (SELECT auth.uid())
        AND status = 'active'
        AND role IN ('admin', 'operator')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = (SELECT auth.uid())
        AND status = 'active'
        AND role IN ('admin', 'operator')
    )
  );

ALTER TABLE public.issue_transactions
  ADD COLUMN IF NOT EXISTS site_name TEXT;

DROP FUNCTION IF EXISTS public.create_issue_transaction(UUID, UUID, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.create_issue_transaction(
  p_employee_id UUID,
  p_pipe_specification_id UUID,
  p_measurement_method TEXT,
  p_original_input_unit TEXT,
  p_gross_weight_g NUMERIC DEFAULT NULL,
  p_tare_weight_g NUMERIC DEFAULT NULL,
  p_before_weight_g NUMERIC DEFAULT NULL,
  p_after_weight_g NUMERIC DEFAULT NULL,
  p_job_reference TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key UUID DEFAULT NULL,
  p_site_name TEXT DEFAULT NULL
)
RETURNS public.issue_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_existing public.issue_transactions;
  v_employee public.employees;
  v_pipe public.pipe_specifications;
  v_cal public.pipe_calibration_revisions;
  v_net_g NUMERIC(14, 4);
  v_len_ft NUMERIC(14, 4);
  v_tx_num TEXT;
  v_site TEXT;
  v_row public.issue_transactions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name INTO v_role, v_actor_name
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role NOT IN ('admin', 'operator') THEN
    RAISE EXCEPTION 'Insufficient permissions to issue pipe';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.issue_transactions
    WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  v_site := NULLIF(TRIM(p_site_name), '');
  IF v_site IS NOT NULL THEN
    INSERT INTO public.sites (site_name, created_by)
    VALUES (v_site, v_uid)
    ON CONFLICT (site_name) DO NOTHING;
  END IF;

  SELECT * INTO v_employee FROM public.employees WHERE id = p_employee_id;
  IF NOT FOUND OR v_employee.status <> 'active' THEN
    RAISE EXCEPTION 'Active employee not found';
  END IF;

  SELECT * INTO v_pipe FROM public.pipe_specifications WHERE id = p_pipe_specification_id;
  IF NOT FOUND OR v_pipe.status <> 'active' THEN
    RAISE EXCEPTION 'Active pipe specification not found';
  END IF;

  SELECT * INTO v_cal
  FROM public.pipe_calibration_revisions
  WHERE pipe_specification_id = p_pipe_specification_id AND is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active calibration found for selected pipe specification';
  END IF;

  IF p_original_input_unit NOT IN ('g', 'kg') THEN
    RAISE EXCEPTION 'Invalid input unit';
  END IF;

  IF p_measurement_method = 'direct' THEN
    IF p_gross_weight_g IS NULL OR p_gross_weight_g <= 0 THEN
      RAISE EXCEPTION 'Gross weight must be positive';
    END IF;
    IF COALESCE(p_tare_weight_g, 0) < 0 THEN
      RAISE EXCEPTION 'Tare weight cannot be negative';
    END IF;
    v_net_g := p_gross_weight_g - COALESCE(p_tare_weight_g, 0);
    IF v_net_g <= 0 THEN
      RAISE EXCEPTION 'Net copper weight must be positive';
    END IF;
  ELSIF p_measurement_method = 'before_after' THEN
    IF p_before_weight_g IS NULL OR p_before_weight_g <= 0 OR p_after_weight_g IS NULL OR p_after_weight_g < 0 THEN
      RAISE EXCEPTION 'Invalid before/after roll weights';
    END IF;
    v_net_g := p_before_weight_g - p_after_weight_g;
    IF v_net_g <= 0 THEN
      RAISE EXCEPTION 'Before weight must be greater than after weight';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid measurement method';
  END IF;

  v_len_ft := ROUND(v_net_g / v_cal.grams_per_foot, 4);
  IF v_len_ft <= 0 THEN
    RAISE EXCEPTION 'Calculated length must be positive';
  END IF;

  v_tx_num := 'ISS-' || TO_CHAR(now() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' || LPAD(nextval('public.issue_tx_seq')::TEXT, 4, '0');

  INSERT INTO public.issue_transactions (
    transaction_number,
    employee_id,
    employee_name_snapshot,
    pipe_specification_id,
    pipe_code_snapshot,
    pipe_name_snapshot,
    calibration_revision_id,
    grams_per_foot_snapshot,
    measurement_method,
    original_input_unit,
    gross_weight_g,
    tare_weight_g,
    before_weight_g,
    after_weight_g,
    net_weight_g,
    calculated_length_ft,
    site_name,
    job_reference,
    notes,
    status,
    created_by,
    idempotency_key
  ) VALUES (
    v_tx_num,
    v_employee.id,
    v_employee.full_name,
    v_pipe.id,
    v_pipe.pipe_code,
    v_pipe.pipe_name,
    v_cal.id,
    v_cal.grams_per_foot,
    p_measurement_method,
    p_original_input_unit,
    p_gross_weight_g,
    COALESCE(p_tare_weight_g, 0),
    p_before_weight_g,
    p_after_weight_g,
    v_net_g,
    v_len_ft,
    v_site,
    NULLIF(TRIM(p_job_reference), ''),
    NULLIF(TRIM(p_notes), ''),
    'posted',
    v_uid,
    p_idempotency_key
  )
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values
  ) VALUES (
    v_uid,
    v_actor_name,
    'issue.created',
    'issue_transaction',
    v_row.id::TEXT,
    to_jsonb(v_row)
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_issue_transaction(UUID, UUID, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_issue_transaction(UUID, UUID, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, UUID, TEXT) TO authenticated;

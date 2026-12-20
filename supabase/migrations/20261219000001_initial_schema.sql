-- ============================================================================
-- UMIYA AIRCONDITIONER — Copper Pipe Calculator & Employee Management Schema
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE public.app_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  business_name TEXT NOT NULL DEFAULT 'UMIYA AIRCONDITIONER',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  scale_resolution_g NUMERIC(10, 4) NOT NULL DEFAULT 1.0000 CHECK (scale_resolution_g > 0),
  return_tolerance_g NUMERIC(10, 4) NOT NULL DEFAULT 5.0000 CHECK (return_tolerance_g >= 0),
  display_precision_ft INTEGER NOT NULL DEFAULT 2 CHECK (display_precision_ft BETWEEN 1 AND 4),
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (id, business_name, timezone, scale_resolution_g, return_tolerance_g, display_precision_ft)
VALUES (1, 'UMIYA AIRCONDITIONER', 'Asia/Kolkata', 1.0000, 5.0000, 2)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator', 'viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  joining_date DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.pipe_specifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipe_code TEXT NOT NULL UNIQUE,
  pipe_name TEXT NOT NULL,
  outside_diameter_mm NUMERIC(8, 3) CHECK (outside_diameter_mm IS NULL OR outside_diameter_mm > 0),
  wall_thickness_mm NUMERIC(8, 3) CHECK (wall_thickness_mm IS NULL OR wall_thickness_mm > 0),
  material_grade TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.pipe_calibration_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipe_specification_id UUID NOT NULL REFERENCES public.pipe_specifications(id) ON DELETE RESTRICT,
  revision_number INTEGER NOT NULL CHECK (revision_number > 0),
  grams_per_foot NUMERIC(12, 4) NOT NULL CHECK (grams_per_foot > 0),
  sample_weight_g NUMERIC(12, 4) CHECK (sample_weight_g IS NULL OR sample_weight_g > 0),
  sample_length_ft NUMERIC(12, 4) CHECK (sample_length_ft IS NULL OR sample_length_ft > 0),
  calibration_method TEXT NOT NULL CHECK (calibration_method IN ('manual', 'sample')),
  calibration_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_active BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (pipe_specification_id, revision_number)
);

CREATE UNIQUE INDEX uq_active_calibration_per_pipe
  ON public.pipe_calibration_revisions (pipe_specification_id)
  WHERE is_active = true;

CREATE TABLE public.issue_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_number TEXT NOT NULL UNIQUE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  employee_name_snapshot TEXT NOT NULL,
  pipe_specification_id UUID NOT NULL REFERENCES public.pipe_specifications(id) ON DELETE RESTRICT,
  pipe_code_snapshot TEXT NOT NULL,
  pipe_name_snapshot TEXT NOT NULL,
  calibration_revision_id UUID NOT NULL REFERENCES public.pipe_calibration_revisions(id) ON DELETE RESTRICT,
  grams_per_foot_snapshot NUMERIC(12, 4) NOT NULL CHECK (grams_per_foot_snapshot > 0),
  measurement_method TEXT NOT NULL CHECK (measurement_method IN ('direct', 'before_after')),
  original_input_unit TEXT NOT NULL CHECK (original_input_unit IN ('g', 'kg')),
  gross_weight_g NUMERIC(14, 4),
  tare_weight_g NUMERIC(14, 4),
  before_weight_g NUMERIC(14, 4),
  after_weight_g NUMERIC(14, 4),
  net_weight_g NUMERIC(14, 4) NOT NULL CHECK (net_weight_g > 0),
  calculated_length_ft NUMERIC(14, 4) NOT NULL CHECK (calculated_length_ft > 0),
  job_reference TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversal_reason TEXT,
  reversed_by UUID REFERENCES auth.users(id),
  reversed_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  idempotency_key UUID UNIQUE
);

CREATE TABLE public.return_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_number TEXT NOT NULL UNIQUE,
  issue_transaction_id UUID NOT NULL REFERENCES public.issue_transactions(id) ON DELETE RESTRICT,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  original_input_unit TEXT NOT NULL CHECK (original_input_unit IN ('g', 'kg')),
  returned_weight_g NUMERIC(14, 4) NOT NULL CHECK (returned_weight_g > 0),
  returned_length_ft NUMERIC(14, 4) NOT NULL CHECK (returned_length_ft > 0),
  grams_per_foot_snapshot NUMERIC(12, 4) NOT NULL CHECK (grams_per_foot_snapshot > 0),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversal_reason TEXT,
  reversed_by UUID REFERENCES auth.users(id),
  reversed_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  idempotency_key UUID UNIQUE
);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id),
  actor_name TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_values JSONB,
  after_values JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

CREATE INDEX idx_employees_status_name ON public.employees (status, full_name);
CREATE INDEX idx_pipe_specs_status_code ON public.pipe_specifications (status, pipe_code);
CREATE INDEX idx_calibrations_pipe_active ON public.pipe_calibration_revisions (pipe_specification_id, is_active);
CREATE INDEX idx_issues_employee_created ON public.issue_transactions (employee_id, created_at DESC);
CREATE INDEX idx_issues_pipe_created ON public.issue_transactions (pipe_specification_id, created_at DESC);
CREATE INDEX idx_issues_status_created ON public.issue_transactions (status, created_at DESC);
CREATE INDEX idx_returns_issue ON public.return_transactions (issue_transaction_id);
CREATE INDEX idx_returns_employee_created ON public.return_transactions (employee_id, created_at DESC);
CREATE INDEX idx_audit_logs_created ON public.audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);

-- Sequences for human-readable transaction numbers
CREATE SEQUENCE public.issue_tx_seq START 1;
CREATE SEQUENCE public.return_tx_seq START 1;

-- ============================================================================
-- 3. UPDATED_AT TRIGGER & USER PROFILE PROVISIONING
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_pipe_specifications_updated_at
  BEFORE UPDATE ON public.pipe_specifications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_count INTEGER;
  v_role TEXT;
  v_display_name TEXT;
BEGIN
  SELECT COUNT(*) INTO v_user_count FROM public.user_profiles;
  v_role := COALESCE(
    NEW.raw_app_meta_data ->> 'role',
    CASE WHEN v_user_count = 0 THEN 'admin' ELSE 'operator' END
  );
  IF v_role NOT IN ('admin', 'operator', 'viewer') THEN
    v_role := 'operator';
  END IF;

  v_display_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'display_name'), ''),
    SPLIT_PART(COALESCE(NEW.email, 'user'), '@', 1)
  );

  INSERT INTO public.user_profiles (id, email, display_name, role, status)
  VALUES (NEW.id, COALESCE(NEW.email, ''), v_display_name, v_role, 'active')
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS) HELPERS & POLICIES
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = (SELECT auth.uid())
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_profiles
  WHERE id = (SELECT auth.uid())
    AND status = 'active'
  LIMIT 1;
$$;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipe_specifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipe_calibration_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issue_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- app_settings
CREATE POLICY "Active users can read app_settings"
  ON public.app_settings FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Admins can update app_settings"
  ON public.app_settings FOR UPDATE
  TO authenticated
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

-- user_profiles
CREATE POLICY "Users can view own profile and admins view all"
  ON public.user_profiles FOR SELECT
  TO authenticated
  USING (id = (SELECT auth.uid()) OR public.current_user_role() = 'admin');

CREATE POLICY "Admins can update user_profiles"
  ON public.user_profiles FOR UPDATE
  TO authenticated
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

-- employees
CREATE POLICY "Active users can read employees"
  ON public.employees FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Admins and operators can insert employees"
  ON public.employees FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_role() IN ('admin', 'operator'));

CREATE POLICY "Admins and operators can update employees"
  ON public.employees FOR UPDATE
  TO authenticated
  USING (public.current_user_role() IN ('admin', 'operator'))
  WITH CHECK (public.current_user_role() IN ('admin', 'operator'));

-- pipe_specifications
CREATE POLICY "Active users can read pipe_specifications"
  ON public.pipe_specifications FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Admins can insert pipe_specifications"
  ON public.pipe_specifications FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_role() = 'admin');

CREATE POLICY "Admins can update pipe_specifications"
  ON public.pipe_specifications FOR UPDATE
  TO authenticated
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

-- pipe_calibration_revisions (immutable once created; only is_active toggled via RPC)
CREATE POLICY "Active users can read pipe_calibration_revisions"
  ON public.pipe_calibration_revisions FOR SELECT
  TO authenticated
  USING (public.is_active_user());

-- issue_transactions (mutations only through atomic RPCs)
CREATE POLICY "Active users can read issue_transactions"
  ON public.issue_transactions FOR SELECT
  TO authenticated
  USING (public.is_active_user());

-- return_transactions (mutations only through atomic RPCs)
CREATE POLICY "Active users can read return_transactions"
  ON public.return_transactions FOR SELECT
  TO authenticated
  USING (public.is_active_user());

-- audit_logs (admins only for SELECT; inserts via RPC/server)
CREATE POLICY "Admins can read audit_logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.current_user_role() = 'admin');

CREATE POLICY "Active users can insert audit_logs for own actions"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND actor_user_id = (SELECT auth.uid()));

-- ============================================================================
-- 5. ATOMIC BUSINESS RPCs
-- ============================================================================

-- Create & optionally activate a calibration revision (Admin only)
CREATE OR REPLACE FUNCTION public.create_calibration_revision(
  p_pipe_specification_id UUID,
  p_calibration_method TEXT,
  p_grams_per_foot NUMERIC DEFAULT NULL,
  p_sample_weight_g NUMERIC DEFAULT NULL,
  p_sample_length_ft NUMERIC DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_activate BOOLEAN DEFAULT true
)
RETURNS public.pipe_calibration_revisions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_computed_g_per_ft NUMERIC(12, 4);
  v_next_rev INTEGER;
  v_row public.pipe_calibration_revisions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name INTO v_role, v_actor_name
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can manage calibrations';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.pipe_specifications WHERE id = p_pipe_specification_id) THEN
    RAISE EXCEPTION 'Pipe specification not found';
  END IF;

  IF p_calibration_method = 'manual' THEN
    IF p_grams_per_foot IS NULL OR p_grams_per_foot <= 0 THEN
      RAISE EXCEPTION 'Grams per foot must be positive';
    END IF;
    v_computed_g_per_ft := ROUND(p_grams_per_foot, 4);
  ELSIF p_calibration_method = 'sample' THEN
    IF p_sample_weight_g IS NULL OR p_sample_weight_g <= 0 OR p_sample_length_ft IS NULL OR p_sample_length_ft <= 0 THEN
      RAISE EXCEPTION 'Sample weight and sample length must be positive';
    END IF;
    v_computed_g_per_ft := ROUND(p_sample_weight_g / p_sample_length_ft, 4);
  ELSE
    RAISE EXCEPTION 'Invalid calibration method';
  END IF;

  SELECT COALESCE(MAX(revision_number), 0) + 1
  INTO v_next_rev
  FROM public.pipe_calibration_revisions
  WHERE pipe_specification_id = p_pipe_specification_id;

  IF p_activate THEN
    UPDATE public.pipe_calibration_revisions
    SET is_active = false
    WHERE pipe_specification_id = p_pipe_specification_id AND is_active = true;
  END IF;

  INSERT INTO public.pipe_calibration_revisions (
    pipe_specification_id,
    revision_number,
    grams_per_foot,
    sample_weight_g,
    sample_length_ft,
    calibration_method,
    is_active,
    notes,
    created_by
  ) VALUES (
    p_pipe_specification_id,
    v_next_rev,
    v_computed_g_per_ft,
    p_sample_weight_g,
    p_sample_length_ft,
    p_calibration_method,
    p_activate,
    p_notes,
    v_uid
  )
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values
  ) VALUES (
    v_uid,
    v_actor_name,
    CASE WHEN p_activate THEN 'calibration.created_and_activated' ELSE 'calibration.created' END,
    'pipe_calibration_revision',
    v_row.id::TEXT,
    to_jsonb(v_row)
  );

  RETURN v_row;
END;
$$;

-- Activate an existing calibration revision (Admin only)
CREATE OR REPLACE FUNCTION public.activate_calibration_revision(
  p_revision_id UUID
)
RETURNS public.pipe_calibration_revisions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_row public.pipe_calibration_revisions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name INTO v_role, v_actor_name
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can activate calibrations';
  END IF;

  SELECT * INTO v_row FROM public.pipe_calibration_revisions WHERE id = p_revision_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Calibration revision not found';
  END IF;

  UPDATE public.pipe_calibration_revisions
  SET is_active = false
  WHERE pipe_specification_id = v_row.pipe_specification_id AND is_active = true;

  UPDATE public.pipe_calibration_revisions
  SET is_active = true
  WHERE id = p_revision_id
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values
  ) VALUES (
    v_uid,
    v_actor_name,
    'calibration.activated',
    'pipe_calibration_revision',
    v_row.id::TEXT,
    to_jsonb(v_row)
  );

  RETURN v_row;
END;
$$;

-- Atomic Issue Transaction RPC (Admin & Operator)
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
  p_idempotency_key UUID DEFAULT NULL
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

-- Atomic Return Transaction RPC (Admin & Operator)
CREATE OR REPLACE FUNCTION public.create_return_transaction(
  p_issue_transaction_id UUID,
  p_original_input_unit TEXT,
  p_returned_weight_g NUMERIC,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS public.return_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_existing public.return_transactions;
  v_issue public.issue_transactions;
  v_already_returned_g NUMERIC(14, 4);
  v_tolerance_g NUMERIC(10, 4);
  v_remaining_g NUMERIC(14, 4);
  v_returned_len_ft NUMERIC(14, 4);
  v_tx_num TEXT;
  v_row public.return_transactions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name INTO v_role, v_actor_name
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role NOT IN ('admin', 'operator') THEN
    RAISE EXCEPTION 'Insufficient permissions to record return';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.return_transactions
    WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  IF p_original_input_unit NOT IN ('g', 'kg') THEN
    RAISE EXCEPTION 'Invalid input unit';
  END IF;

  IF p_returned_weight_g IS NULL OR p_returned_weight_g <= 0 THEN
    RAISE EXCEPTION 'Returned weight must be positive';
  END IF;

  SELECT * INTO v_issue
  FROM public.issue_transactions
  WHERE id = p_issue_transaction_id
  FOR UPDATE;

  IF NOT FOUND OR v_issue.status <> 'posted' THEN
    RAISE EXCEPTION 'Posted issue transaction not found';
  END IF;

  SELECT COALESCE(SUM(returned_weight_g), 0)
  INTO v_already_returned_g
  FROM public.return_transactions
  WHERE issue_transaction_id = v_issue.id AND status = 'posted';

  SELECT return_tolerance_g INTO v_tolerance_g FROM public.app_settings WHERE id = 1;
  v_tolerance_g := COALESCE(v_tolerance_g, 0);

  v_remaining_g := v_issue.net_weight_g - v_already_returned_g;

  IF p_returned_weight_g > (v_remaining_g + v_tolerance_g) THEN
    RAISE EXCEPTION 'Returned weight (%.2fg) exceeds remaining issued weight (%.2fg) + tolerance (%.2fg)',
      p_returned_weight_g, v_remaining_g, v_tolerance_g;
  END IF;

  -- Use the ORIGINAL issue calibration snapshot
  v_returned_len_ft := ROUND(p_returned_weight_g / v_issue.grams_per_foot_snapshot, 4);
  v_tx_num := 'RET-' || TO_CHAR(now() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' || LPAD(nextval('public.return_tx_seq')::TEXT, 4, '0');

  INSERT INTO public.return_transactions (
    transaction_number,
    issue_transaction_id,
    employee_id,
    original_input_unit,
    returned_weight_g,
    returned_length_ft,
    grams_per_foot_snapshot,
    notes,
    status,
    created_by,
    idempotency_key
  ) VALUES (
    v_tx_num,
    v_issue.id,
    v_issue.employee_id,
    p_original_input_unit,
    p_returned_weight_g,
    v_returned_len_ft,
    v_issue.grams_per_foot_snapshot,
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
    'return.created',
    'return_transaction',
    v_row.id::TEXT,
    to_jsonb(v_row)
  );

  RETURN v_row;
END;
$$;

-- Admin-only Transaction Reversal RPC
CREATE OR REPLACE FUNCTION public.reverse_transaction(
  p_entity_type TEXT,
  p_transaction_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_before JSONB;
  v_after JSONB;
  v_active_returns INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name INTO v_role, v_actor_name
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can reverse transactions';
  END IF;

  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 3 THEN
    RAISE EXCEPTION 'A valid reversal reason is required';
  END IF;

  IF p_entity_type = 'issue_transaction' THEN
    SELECT to_jsonb(t) INTO v_before FROM public.issue_transactions t WHERE id = p_transaction_id FOR UPDATE;
    IF v_before IS NULL THEN
      RAISE EXCEPTION 'Issue transaction not found';
    END IF;
    IF (v_before ->> 'status') = 'reversed' THEN
      RAISE EXCEPTION 'Transaction is already reversed';
    END IF;
    SELECT COUNT(*) INTO v_active_returns
    FROM public.return_transactions
    WHERE issue_transaction_id = p_transaction_id AND status = 'posted';
    IF v_active_returns > 0 THEN
      RAISE EXCEPTION 'Cannot reverse an issue that has posted returns; reverse the returns first';
    END IF;

    UPDATE public.issue_transactions
    SET status = 'reversed', reversal_reason = TRIM(p_reason), reversed_by = v_uid, reversed_at = now()
    WHERE id = p_transaction_id;

    SELECT to_jsonb(t) INTO v_after FROM public.issue_transactions t WHERE id = p_transaction_id;

  ELSIF p_entity_type = 'return_transaction' THEN
    SELECT to_jsonb(t) INTO v_before FROM public.return_transactions t WHERE id = p_transaction_id FOR UPDATE;
    IF v_before IS NULL THEN
      RAISE EXCEPTION 'Return transaction not found';
    END IF;
    IF (v_before ->> 'status') = 'reversed' THEN
      RAISE EXCEPTION 'Transaction is already reversed';
    END IF;

    UPDATE public.return_transactions
    SET status = 'reversed', reversal_reason = TRIM(p_reason), reversed_by = v_uid, reversed_at = now()
    WHERE id = p_transaction_id;

    SELECT to_jsonb(t) INTO v_after FROM public.return_transactions t WHERE id = p_transaction_id;
  ELSE
    RAISE EXCEPTION 'Invalid entity type';
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, before_values, after_values, reason
  ) VALUES (
    v_uid,
    v_actor_name,
    p_entity_type || '.reversed',
    p_entity_type,
    p_transaction_id::TEXT,
    v_before,
    v_after,
    TRIM(p_reason)
  );

  RETURN v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.create_calibration_revision(UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_calibration_revision(UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.activate_calibration_revision(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_calibration_revision(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.create_issue_transaction(UUID, UUID, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_issue_transaction(UUID, UUID, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.create_return_transaction(UUID, TEXT, NUMERIC, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_return_transaction(UUID, TEXT, NUMERIC, TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.reverse_transaction(TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_transaction(TEXT, UUID, TEXT) TO authenticated;

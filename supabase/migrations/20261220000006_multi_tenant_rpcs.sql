-- ============================================================================
-- Strict Multi-Tenant Organization Isolation (RPC Functions)
-- ============================================================================

-- 1. create_organisation_and_admin: starts fresh with its own app_settings & 0 data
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

  INSERT INTO public.app_settings (
    organization_id, business_name, updated_by
  ) VALUES (
    v_org.id, v_name, v_uid
  );

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values, organization_id
  ) VALUES (
    v_uid,
    COALESCE(NULLIF(TRIM(p_display_name), ''), 'Admin'),
    'organization.created',
    'organization',
    v_org.id::TEXT,
    jsonb_build_object('org_code', v_org.org_code, 'org_name', v_org.org_name),
    v_org.id
  );

  RETURN v_org;
END;
$$;

-- 2. join_organisation_as_employee: scopes employee lookup & uniqueness to v_org.id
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
  v_phone TEXT := NULLIF(TRIM(COALESCE(p_phone, '')), '');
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

  SELECT * INTO v_emp FROM public.employees WHERE user_id = v_uid;
  IF NOT FOUND THEN
    IF EXISTS (
      SELECT 1 FROM public.employees
      WHERE organization_id = v_org.id
        AND LOWER(TRIM(full_name)) = LOWER(v_name)
    ) THEN
      RAISE EXCEPTION 'An employee named "%" is already registered in this organisation', v_name;
    END IF;
    IF v_phone IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.employees
      WHERE organization_id = v_org.id
        AND TRIM(phone) = v_phone
    ) THEN
      RAISE EXCEPTION 'Phone number "%" is already registered to another employee in this organisation', v_phone;
    END IF;
  END IF;

  UPDATE public.user_profiles
  SET role = 'employee',
      organization_id = v_org.id,
      display_name = v_name,
      status = 'active'
  WHERE id = v_uid;

  IF v_emp.id IS NULL THEN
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
    actor_user_id, actor_name, action, entity_type, entity_id, after_values, organization_id
  ) VALUES (
    v_uid,
    v_name,
    'employee.joined_organization',
    'employee',
    v_emp.id::TEXT,
    jsonb_build_object('org_code', v_org.org_code, 'employee_code', v_emp.employee_code),
    v_org.id
  );

  RETURN v_emp;
END;
$$;

-- 3. create_calibration_revision: verifies pipe belongs to caller's org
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
  v_org_id UUID;
  v_computed_g_per_ft NUMERIC(12, 4);
  v_next_rev INTEGER;
  v_row public.pipe_calibration_revisions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can manage calibrations';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.pipe_specifications
    WHERE id = p_pipe_specification_id AND organization_id = v_org_id
  ) THEN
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
    created_by,
    organization_id
  ) VALUES (
    p_pipe_specification_id,
    v_next_rev,
    v_computed_g_per_ft,
    p_sample_weight_g,
    p_sample_length_ft,
    p_calibration_method,
    p_activate,
    p_notes,
    v_uid,
    v_org_id
  )
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    CASE WHEN p_activate THEN 'calibration.created_and_activated' ELSE 'calibration.created' END,
    'pipe_calibration_revision',
    v_row.id::TEXT,
    to_jsonb(v_row),
    v_org_id
  );

  RETURN v_row;
END;
$$;

-- 4. activate_calibration_revision: verifies revision belongs to caller's org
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
  v_org_id UUID;
  v_row public.pipe_calibration_revisions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can activate calibrations';
  END IF;

  SELECT * INTO v_row
  FROM public.pipe_calibration_revisions
  WHERE id = p_revision_id AND organization_id = v_org_id;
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
    actor_user_id, actor_name, action, entity_type, entity_id, after_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'calibration.activated',
    'pipe_calibration_revision',
    v_row.id::TEXT,
    to_jsonb(v_row),
    v_org_id
  );

  RETURN v_row;
END;
$$;

-- 5. create_issue_transaction: enforces organization_id on site, employee, pipe, issue, audit_log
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
  v_org_id UUID;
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

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role NOT IN ('admin', 'operator') THEN
    RAISE EXCEPTION 'Insufficient permissions to issue pipe';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.issue_transactions
    WHERE idempotency_key = p_idempotency_key AND organization_id = v_org_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  v_site := NULLIF(TRIM(p_site_name), '');
  IF v_site IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.sites
      WHERE organization_id = v_org_id AND LOWER(TRIM(site_name)) = LOWER(v_site)
    ) THEN
      INSERT INTO public.sites (site_name, created_by, organization_id)
      VALUES (v_site, v_uid, v_org_id);
    END IF;
  END IF;

  SELECT * INTO v_employee
  FROM public.employees
  WHERE id = p_employee_id AND organization_id = v_org_id;
  IF NOT FOUND OR v_employee.status <> 'active' THEN
    RAISE EXCEPTION 'Active employee not found';
  END IF;

  SELECT * INTO v_pipe
  FROM public.pipe_specifications
  WHERE id = p_pipe_specification_id AND organization_id = v_org_id;
  IF NOT FOUND OR v_pipe.status <> 'active' THEN
    RAISE EXCEPTION 'Active pipe specification not found';
  END IF;

  SELECT * INTO v_cal
  FROM public.pipe_calibration_revisions
  WHERE pipe_specification_id = p_pipe_specification_id
    AND organization_id = v_org_id
    AND is_active = true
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
    idempotency_key,
    organization_id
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
    p_idempotency_key,
    v_org_id
  )
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'issue.created',
    'issue_transaction',
    v_row.id::TEXT,
    to_jsonb(v_row),
    v_org_id
  );

  RETURN v_row;
END;
$$;

-- 6. create_return_transaction: enforces organization_id and org-specific app_settings tolerance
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
  v_org_id UUID;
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

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role NOT IN ('admin', 'operator') THEN
    RAISE EXCEPTION 'Insufficient permissions to record return';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.return_transactions
    WHERE idempotency_key = p_idempotency_key AND organization_id = v_org_id;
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
  WHERE id = p_issue_transaction_id AND organization_id = v_org_id
  FOR UPDATE;

  IF NOT FOUND OR v_issue.status <> 'posted' THEN
    RAISE EXCEPTION 'Posted issue transaction not found';
  END IF;

  SELECT COALESCE(SUM(returned_weight_g), 0)
  INTO v_already_returned_g
  FROM public.return_transactions
  WHERE issue_transaction_id = v_issue.id AND status = 'posted';

  SELECT return_tolerance_g INTO v_tolerance_g
  FROM public.app_settings
  WHERE organization_id = v_org_id;
  v_tolerance_g := COALESCE(v_tolerance_g, 5);

  v_remaining_g := v_issue.net_weight_g - v_already_returned_g;

  IF p_returned_weight_g > (v_remaining_g + v_tolerance_g) THEN
    RAISE EXCEPTION 'Returned weight (%.2fg) exceeds remaining issued weight (%.2fg) + tolerance (%.2fg)',
      p_returned_weight_g, v_remaining_g, v_tolerance_g;
  END IF;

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
    idempotency_key,
    organization_id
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
    p_idempotency_key,
    v_org_id
  )
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, after_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'return.created',
    'return_transaction',
    v_row.id::TEXT,
    to_jsonb(v_row),
    v_org_id
  );

  RETURN v_row;
END;
$$;

-- 7. reverse_transaction: enforces organization_id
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
  v_org_id UUID;
  v_before JSONB;
  v_after JSONB;
  v_active_returns INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can reverse transactions';
  END IF;

  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 3 THEN
    RAISE EXCEPTION 'A valid reversal reason is required';
  END IF;

  IF p_entity_type = 'issue_transaction' THEN
    SELECT to_jsonb(t) INTO v_before
    FROM public.issue_transactions t
    WHERE id = p_transaction_id AND organization_id = v_org_id
    FOR UPDATE;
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
    WHERE id = p_transaction_id AND organization_id = v_org_id;

    SELECT to_jsonb(t) INTO v_after FROM public.issue_transactions t WHERE id = p_transaction_id;

  ELSIF p_entity_type = 'return_transaction' THEN
    SELECT to_jsonb(t) INTO v_before
    FROM public.return_transactions t
    WHERE id = p_transaction_id AND organization_id = v_org_id
    FOR UPDATE;
    IF v_before IS NULL THEN
      RAISE EXCEPTION 'Return transaction not found';
    END IF;
    IF (v_before ->> 'status') = 'reversed' THEN
      RAISE EXCEPTION 'Transaction is already reversed';
    END IF;

    UPDATE public.return_transactions
    SET status = 'reversed', reversal_reason = TRIM(p_reason), reversed_by = v_uid, reversed_at = now()
    WHERE id = p_transaction_id AND organization_id = v_org_id;

    SELECT to_jsonb(t) INTO v_after FROM public.return_transactions t WHERE id = p_transaction_id;
  ELSE
    RAISE EXCEPTION 'Invalid entity type';
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, before_values, after_values, reason, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    p_entity_type || '.reversed',
    p_entity_type,
    p_transaction_id::TEXT,
    v_before,
    v_after,
    TRIM(p_reason),
    v_org_id
  );

  RETURN v_after;
END;
$$;

-- 8. delete_issue_entry: enforces organization_id
CREATE OR REPLACE FUNCTION public.delete_issue_entry(p_issue_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_org_id UUID;
  v_issue public.issue_transactions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role NOT IN ('admin', 'operator') THEN
    RAISE EXCEPTION 'Insufficient permissions to delete entries';
  END IF;

  SELECT * INTO v_issue
  FROM public.issue_transactions
  WHERE id = p_issue_id AND organization_id = v_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Issue entry not found';
  END IF;

  DELETE FROM public.return_transactions
  WHERE issue_transaction_id = p_issue_id AND organization_id = v_org_id;

  DELETE FROM public.issue_transactions
  WHERE id = p_issue_id AND organization_id = v_org_id;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, before_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'issue.deleted',
    'issue_transaction',
    p_issue_id::TEXT,
    to_jsonb(v_issue),
    v_org_id
  );

  RETURN TRUE;
END;
$$;

-- 9. delete_site_and_entries: enforces organization_id
CREATE OR REPLACE FUNCTION public.delete_site_and_entries(p_site_name TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_org_id UUID;
  v_site_name TEXT := NULLIF(TRIM(p_site_name), '');
  v_deleted_issues INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role NOT IN ('admin', 'operator') THEN
    RAISE EXCEPTION 'Insufficient permissions to delete sites';
  END IF;

  IF v_site_name IS NULL THEN
    RAISE EXCEPTION 'Site name is required';
  END IF;

  DELETE FROM public.return_transactions
  WHERE organization_id = v_org_id
    AND issue_transaction_id IN (
      SELECT id FROM public.issue_transactions
      WHERE organization_id = v_org_id AND site_name = v_site_name
    );

  DELETE FROM public.issue_transactions
  WHERE organization_id = v_org_id AND site_name = v_site_name;
  GET DIAGNOSTICS v_deleted_issues = ROW_COUNT;

  DELETE FROM public.sites
  WHERE organization_id = v_org_id AND site_name = v_site_name;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, before_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'site.deleted',
    'site',
    v_site_name,
    jsonb_build_object('site_name', v_site_name, 'deleted_issues', v_deleted_issues),
    v_org_id
  );

  RETURN TRUE;
END;
$$;

-- 10. reset_all_entry_data: ONLY deletes entries for the caller's organization_id
CREATE OR REPLACE FUNCTION public.reset_all_entry_data(
  p_org_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_org_id UUID;
  v_org public.organizations;
  v_deleted_returns INT := 0;
  v_deleted_issues INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can reset entry data';
  END IF;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Organisation not found for your account';
  END IF;

  SELECT * INTO v_org
  FROM public.organizations
  WHERE id = v_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organisation not found';
  END IF;

  IF v_org.joining_password_hash IS NULL
     OR crypt(COALESCE(p_org_password, ''), v_org.joining_password_hash) <> v_org.joining_password_hash THEN
    RAISE EXCEPTION 'Invalid organisation password';
  END IF;

  DELETE FROM public.return_transactions WHERE organization_id = v_org_id;
  GET DIAGNOSTICS v_deleted_returns = ROW_COUNT;

  DELETE FROM public.issue_transactions WHERE organization_id = v_org_id;
  GET DIAGNOSTICS v_deleted_issues = ROW_COUNT;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, before_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'entries.reset_all',
    'organization',
    v_org.id::TEXT,
    jsonb_build_object(
      'deleted_issues', v_deleted_issues,
      'deleted_returns', v_deleted_returns
    ),
    v_org_id
  );

  RETURN jsonb_build_object(
    'deleted_issues', v_deleted_issues,
    'deleted_returns', v_deleted_returns
  );
END;
$$;

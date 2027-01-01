-- ============================================================================
-- Granular Operator Access Permissions (RLS + RPC enforcement)
-- Allows organisation admins to grant/revoke individual operator permissions
-- via app_settings.ui_access_config -> operatorAccess.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.operator_has_permission(
  p_perm TEXT,
  p_default BOOLEAN DEFAULT FALSE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := public.current_user_role();
  v_org_id UUID := public.current_user_org_id();
  v_val TEXT;
BEGIN
  IF v_role = 'admin' THEN
    RETURN TRUE;
  END IF;

  IF v_role IS DISTINCT FROM 'operator' OR v_org_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT ui_access_config -> 'operatorAccess' ->> p_perm
  INTO v_val
  FROM public.app_settings
  WHERE organization_id = v_org_id
  LIMIT 1;

  IF v_val IS NULL THEN
    RETURN p_default;
  END IF;

  RETURN LOWER(v_val) = 'true';
END;
$$;

REVOKE ALL ON FUNCTION public.operator_has_permission(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.operator_has_permission(TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.employee_has_permission(
  p_perm TEXT,
  p_default BOOLEAN DEFAULT FALSE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := public.current_user_role();
  v_org_id UUID := public.current_user_org_id();
  v_val TEXT;
BEGIN
  IF v_role = 'admin' THEN
    RETURN TRUE;
  END IF;

  IF v_role IS DISTINCT FROM 'employee' OR v_org_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT ui_access_config -> 'employeeAccess' ->> p_perm
  INTO v_val
  FROM public.app_settings
  WHERE organization_id = v_org_id
  LIMIT 1;

  IF v_val IS NULL THEN
    RETURN p_default;
  END IF;

  RETURN LOWER(v_val) = 'true';
END;
$$;

REVOKE ALL ON FUNCTION public.employee_has_permission(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.employee_has_permission(TEXT, BOOLEAN) TO authenticated;

-- 0. sites: allow permitted operators and permitted employees to insert sites
DROP POLICY IF EXISTS "Org-scoped insert sites" ON public.sites;
CREATE POLICY "Org-scoped insert sites"
  ON public.sites FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canAddSite', true)
      OR public.employee_has_permission('canAddSite', false)
    )
  );

-- 1. pipe_specifications: allow operators with corresponding permissions
DROP POLICY IF EXISTS "Org admins can insert pipe_specifications" ON public.pipe_specifications;
CREATE POLICY "Org admins and permitted operators can insert pipe_specifications"
  ON public.pipe_specifications FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canAddPipe', false)
    )
  );

DROP POLICY IF EXISTS "Org admins can update pipe_specifications" ON public.pipe_specifications;
CREATE POLICY "Org admins and permitted operators can update pipe_specifications"
  ON public.pipe_specifications FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canEditPipe', false)
      OR public.operator_has_permission('canTogglePipeStatus', false)
    )
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canEditPipe', false)
      OR public.operator_has_permission('canTogglePipeStatus', false)
    )
  );

DROP POLICY IF EXISTS "Org admins can delete pipe_specifications" ON public.pipe_specifications;
CREATE POLICY "Org admins and permitted operators can delete pipe_specifications"
  ON public.pipe_specifications FOR DELETE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canDeletePipe', false)
    )
  );

-- 2. material_rolls: allow operators with corresponding permissions
DROP POLICY IF EXISTS "Org admins can manage material_rolls" ON public.material_rolls;
CREATE POLICY "Org admins and permitted operators can manage material_rolls"
  ON public.material_rolls FOR ALL
  TO authenticated
  USING (
    organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canAddRoll', false)
      OR public.operator_has_permission('canEditRoll', false)
      OR public.operator_has_permission('canToggleRollStatus', false)
      OR public.operator_has_permission('canDeleteRoll', false)
    )
  )
  WITH CHECK (
    organization_id IS NOT NULL
    AND organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canAddRoll', false)
      OR public.operator_has_permission('canEditRoll', false)
      OR public.operator_has_permission('canToggleRollStatus', false)
      OR public.operator_has_permission('canDeleteRoll', false)
    )
  );

-- 3. issue_transactions & return_transactions UPDATE policies (for edit & completion toggle)
DROP POLICY IF EXISTS "Org-scoped update issue_transactions" ON public.issue_transactions;
CREATE POLICY "Org-scoped update issue_transactions"
  ON public.issue_transactions FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canEditIssueEntry', false)
      OR public.operator_has_permission('canToggleIssueCompletion', true)
      OR public.operator_has_permission('canReverseTransaction', false)
    )
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canEditIssueEntry', false)
      OR public.operator_has_permission('canToggleIssueCompletion', true)
      OR public.operator_has_permission('canReverseTransaction', false)
    )
  );

DROP POLICY IF EXISTS "Org-scoped update return_transactions" ON public.return_transactions;
CREATE POLICY "Org-scoped update return_transactions"
  ON public.return_transactions FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canEditReturnEntry', false)
    )
  )
  WITH CHECK (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('canEditReturnEntry', false)
    )
  );

-- 4. audit_logs SELECT policy: allow permitted operators
DROP POLICY IF EXISTS "Org admins can read audit_logs" ON public.audit_logs;
CREATE POLICY "Org admins and permitted operators can read audit_logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (
    organization_id = public.current_user_org_id()
    AND (
      public.current_user_role() = 'admin'
      OR public.operator_has_permission('showAuditLogs', false)
    )
  );

-- 5. Update RPCs to allow permitted operators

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

  IF NOT (
    v_role = 'admin'
    OR (v_role = 'operator' AND public.operator_has_permission('canManageCalibrations', false))
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to manage calibrations';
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

  IF NOT (
    v_role = 'admin'
    OR (v_role = 'operator' AND public.operator_has_permission('canManageCalibrations', false))
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to activate calibrations';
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

  IF NOT (
    v_role = 'admin'
    OR (v_role = 'operator' AND public.operator_has_permission('canReverseTransaction', false))
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to reverse transactions';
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

  IF NOT (
    v_role = 'admin'
    OR (v_role = 'operator' AND public.operator_has_permission('canDeleteIssueEntry', false))
  ) THEN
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

  IF NOT (
    v_role = 'admin'
    OR (v_role = 'operator' AND public.operator_has_permission('canDeleteSite', false))
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to delete sites';
  END IF;

  IF v_site_name IS NULL THEN
    RAISE EXCEPTION 'Site name is required';
  END IF;

  DELETE FROM public.return_transactions
  WHERE organization_id = v_org_id
    AND issue_transaction_id IN (
      SELECT id FROM public.issue_transactions WHERE site_name = v_site_name AND organization_id = v_org_id
    );

  DELETE FROM public.issue_transactions
  WHERE site_name = v_site_name AND organization_id = v_org_id;
  GET DIAGNOSTICS v_deleted_issues = ROW_COUNT;

  DELETE FROM public.sites
  WHERE site_name = v_site_name AND organization_id = v_org_id;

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

CREATE OR REPLACE FUNCTION public.admin_delete_employee(
  p_employee_id UUID,
  p_entry_mode TEXT DEFAULT 'anonymize'
)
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
  v_emp public.employees;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_org_id IS NULL OR NOT (
    v_role = 'admin'
    OR (v_role = 'operator' AND public.operator_has_permission('canDeleteEmployee', false))
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to delete employees';
  END IF;

  IF p_entry_mode NOT IN ('anonymize', 'delete_entries') THEN
    RAISE EXCEPTION 'Invalid entry deletion mode: %', p_entry_mode;
  END IF;

  SELECT * INTO v_emp
  FROM public.employees
  WHERE id = p_employee_id
    AND organization_id = v_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found in your organisation';
  END IF;

  IF p_entry_mode = 'delete_entries' THEN
    DELETE FROM public.return_transactions
    WHERE employee_id = p_employee_id
       OR issue_transaction_id IN (
         SELECT id FROM public.issue_transactions WHERE employee_id = p_employee_id
       );

    DELETE FROM public.issue_transactions
    WHERE employee_id = p_employee_id;
  ELSE
    UPDATE public.issue_transactions
    SET employee_id = NULL,
        employee_name_snapshot = 'Entry by Deleted Employee'
    WHERE employee_id = p_employee_id;

    UPDATE public.return_transactions
    SET employee_id = NULL
    WHERE employee_id = p_employee_id;
  END IF;

  DELETE FROM public.employees
  WHERE id = p_employee_id
    AND organization_id = v_org_id;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id,
    before_values, after_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'employee.deleted',
    'employee',
    p_employee_id::TEXT,
    to_jsonb(v_emp),
    jsonb_build_object('entry_mode', p_entry_mode),
    v_org_id
  );

  RETURN TRUE;
END;
$$;

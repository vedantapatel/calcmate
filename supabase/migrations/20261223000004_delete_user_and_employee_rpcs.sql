-- ============================================================================
-- Permanent Delete RPCs for Employees (with entry handling option) & User Accounts
-- ============================================================================

-- 1. Allow employee_id to be NULL on issue_transactions and return_transactions
--    so deleting an employee can preserve entries as "Entry by Deleted Employee".
ALTER TABLE public.issue_transactions
  ALTER COLUMN employee_id DROP NOT NULL;

ALTER TABLE public.return_transactions
  ALTER COLUMN employee_id DROP NOT NULL;

ALTER TABLE public.issue_transactions
  DROP CONSTRAINT IF EXISTS issue_transactions_employee_id_fkey;
ALTER TABLE public.issue_transactions
  ADD CONSTRAINT issue_transactions_employee_id_fkey
  FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;

ALTER TABLE public.return_transactions
  DROP CONSTRAINT IF EXISTS return_transactions_employee_id_fkey;
ALTER TABLE public.return_transactions
  ADD CONSTRAINT return_transactions_employee_id_fkey
  FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;

-- Allow created_by to be NULL when a user account is permanently deleted
ALTER TABLE public.issue_transactions
  ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE public.return_transactions
  ALTER COLUMN created_by DROP NOT NULL;

-- 2. Admin-only RPC: permanently delete an employee
--    p_entry_mode: 'anonymize' (keep entries, mark as 'Entry by Deleted Employee')
--                  or 'delete_entries' (permanently delete employee's issue/return entries)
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

  IF v_role IS DISTINCT FROM 'admin' OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Only active organisation admins can delete employees';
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

REVOKE ALL ON FUNCTION public.admin_delete_employee(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_employee(UUID, TEXT) TO authenticated;

-- 3. Admin-only RPC: permanently delete a user account in the same organisation
CREATE OR REPLACE FUNCTION public.admin_delete_user_account(
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_actor_name TEXT;
  v_org_id UUID;
  v_target public.user_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_user_id = v_uid THEN
    RAISE EXCEPTION 'You cannot delete your own admin account';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Only active organisation admins can delete user accounts';
  END IF;

  SELECT * INTO v_target
  FROM public.user_profiles
  WHERE id = p_user_id
    AND organization_id = v_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User account not found in your organisation';
  END IF;

  -- Unlink and clear foreign key references to auth.users(id)
  UPDATE public.employees SET user_id = NULL WHERE user_id = p_user_id;
  UPDATE public.employees SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.app_settings SET updated_by = NULL WHERE updated_by = p_user_id;
  UPDATE public.pipe_specifications SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.pipe_calibration_revisions SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.sites SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.material_rolls SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.employee_return_requests SET reviewed_by = NULL WHERE reviewed_by = p_user_id;
  UPDATE public.employee_return_requests SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.issue_transactions SET reversed_by = NULL WHERE reversed_by = p_user_id;
  UPDATE public.issue_transactions SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.return_transactions SET reversed_by = NULL WHERE reversed_by = p_user_id;
  UPDATE public.return_transactions SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.audit_logs SET actor_user_id = NULL WHERE actor_user_id = p_user_id;
  UPDATE public.organizations SET created_by = NULL WHERE created_by = p_user_id;

  -- Delete from auth.users (cascades to public.user_profiles)
  DELETE FROM auth.users WHERE id = p_user_id;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id,
    before_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'user.deleted',
    'user_profile',
    p_user_id::TEXT,
    to_jsonb(v_target),
    v_org_id
  );

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_user_account(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user_account(UUID) TO authenticated;

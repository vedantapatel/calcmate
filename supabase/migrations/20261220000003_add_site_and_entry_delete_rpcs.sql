-- Atomic RPCs to delete a site (with all its entries) or a single issue entry (with linked returns)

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
  v_issue public.issue_transactions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name INTO v_role, v_actor_name
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role NOT IN ('admin', 'operator') THEN
    RAISE EXCEPTION 'Insufficient permissions to delete entries';
  END IF;

  SELECT * INTO v_issue
  FROM public.issue_transactions
  WHERE id = p_issue_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Issue entry not found';
  END IF;

  DELETE FROM public.return_transactions
  WHERE issue_transaction_id = p_issue_id;

  DELETE FROM public.issue_transactions
  WHERE id = p_issue_id;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, before_values
  ) VALUES (
    v_uid,
    v_actor_name,
    'issue.deleted',
    'issue_transaction',
    p_issue_id::TEXT,
    to_jsonb(v_issue)
  );

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_issue_entry(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_issue_entry(UUID) TO authenticated;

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
  v_site_name TEXT := NULLIF(TRIM(p_site_name), '');
  v_deleted_issues INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name INTO v_role, v_actor_name
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role NOT IN ('admin', 'operator') THEN
    RAISE EXCEPTION 'Insufficient permissions to delete sites';
  END IF;

  IF v_site_name IS NULL THEN
    RAISE EXCEPTION 'Site name is required';
  END IF;

  DELETE FROM public.return_transactions
  WHERE issue_transaction_id IN (
    SELECT id FROM public.issue_transactions WHERE site_name = v_site_name
  );

  DELETE FROM public.issue_transactions
  WHERE site_name = v_site_name;
  GET DIAGNOSTICS v_deleted_issues = ROW_COUNT;

  DELETE FROM public.sites
  WHERE site_name = v_site_name;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, before_values
  ) VALUES (
    v_uid,
    v_actor_name,
    'site.deleted',
    'site',
    v_site_name,
    jsonb_build_object('site_name', v_site_name, 'deleted_issues', v_deleted_issues)
  );

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_site_and_entries(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_site_and_entries(TEXT) TO authenticated;

-- Admin-only RPC to reset all material issue and return entry data after verifying the organisation password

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

  DELETE FROM public.return_transactions WHERE TRUE;
  GET DIAGNOSTICS v_deleted_returns = ROW_COUNT;

  DELETE FROM public.issue_transactions WHERE TRUE;
  GET DIAGNOSTICS v_deleted_issues = ROW_COUNT;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id, before_values
  ) VALUES (
    v_uid,
    v_actor_name,
    'entries.reset_all',
    'organization',
    v_org.id::TEXT,
    jsonb_build_object(
      'deleted_issues', v_deleted_issues,
      'deleted_returns', v_deleted_returns
    )
  );

  RETURN jsonb_build_object(
    'deleted_issues', v_deleted_issues,
    'deleted_returns', v_deleted_returns
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reset_all_entry_data(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_all_entry_data(TEXT) TO authenticated;

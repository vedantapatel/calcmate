-- ============================================================================
-- Admin-only RPC to verify the organisation password (used for privileged role assignment)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_organisation_password(
  p_org_password TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT;
  v_org_id UUID;
  v_hash TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, organization_id
  INTO v_role, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only administrators can verify the organisation password';
  END IF;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Organisation not found for your account';
  END IF;

  SELECT joining_password_hash INTO v_hash
  FROM public.organizations
  WHERE id = v_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organisation not found';
  END IF;

  IF v_hash IS NULL
     OR crypt(COALESCE(p_org_password, ''), v_hash) <> v_hash THEN
    RAISE EXCEPTION 'Invalid organisation password';
  END IF;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_organisation_password(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_organisation_password(TEXT) TO authenticated;

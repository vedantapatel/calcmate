-- ============================================================================
-- Admin Full Edit Access, User Password/Details Update RPC,
-- Entry Creator Name Snapshot, and Material/Roll Assign Date
-- ============================================================================

-- 1. Entry creator name snapshot on issue_transactions & return_transactions
ALTER TABLE public.issue_transactions
  ADD COLUMN IF NOT EXISTS created_by_name_snapshot TEXT;

ALTER TABLE public.return_transactions
  ADD COLUMN IF NOT EXISTS created_by_name_snapshot TEXT;

UPDATE public.issue_transactions i
SET created_by_name_snapshot = up.display_name
FROM public.user_profiles up
WHERE i.created_by = up.id
  AND i.created_by_name_snapshot IS NULL;

UPDATE public.return_transactions r
SET created_by_name_snapshot = up.display_name
FROM public.user_profiles up
WHERE r.created_by = up.id
  AND r.created_by_name_snapshot IS NULL;

-- 2. Assign Date (assigned_at) on pipe_specifications and material_rolls
ALTER TABLE public.pipe_specifications
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.material_rolls
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.pipe_specifications
SET assigned_at = created_at
WHERE assigned_at IS NULL OR assigned_at > created_at;

UPDATE public.material_rolls
SET assigned_at = created_at
WHERE assigned_at IS NULL OR assigned_at > created_at;

-- 3. Admin-only RPC: update user account details (display_name, email, role, status) & optional password
CREATE OR REPLACE FUNCTION public.admin_update_user_account(
  p_user_id UUID,
  p_display_name TEXT,
  p_email TEXT,
  p_role TEXT,
  p_status TEXT,
  p_new_password TEXT DEFAULT NULL
)
RETURNS public.user_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_admin_role TEXT;
  v_actor_name TEXT;
  v_org_id UUID;
  v_before public.user_profiles;
  v_after public.user_profiles;
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_name TEXT := TRIM(COALESCE(p_display_name, ''));
  v_password TEXT := NULLIF(COALESCE(p_new_password, ''), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, display_name, organization_id
  INTO v_admin_role, v_actor_name, v_org_id
  FROM public.user_profiles
  WHERE id = v_uid AND status = 'active';

  IF v_admin_role IS DISTINCT FROM 'admin' OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Only active organisation admins can update user accounts';
  END IF;

  IF p_role NOT IN ('admin', 'operator', 'viewer', 'employee') THEN
    RAISE EXCEPTION 'Invalid role: %', p_role;
  END IF;

  IF p_status NOT IN ('active', 'inactive') THEN
    RAISE EXCEPTION 'Invalid status: %', p_status;
  END IF;

  IF LENGTH(v_name) < 1 THEN
    RAISE EXCEPTION 'Display name is required';
  END IF;

  IF LENGTH(v_email) < 3 OR POSITION('@' IN v_email) = 0 THEN
    RAISE EXCEPTION 'Valid email address is required';
  END IF;

  IF v_password IS NOT NULL AND LENGTH(v_password) < 8 THEN
    RAISE EXCEPTION 'New password must be at least 8 characters';
  END IF;

  IF p_user_id = v_uid AND (p_status <> 'active' OR p_role <> 'admin') THEN
    RAISE EXCEPTION 'You cannot deactivate or demote your own admin account';
  END IF;

  SELECT * INTO v_before
  FROM public.user_profiles
  WHERE id = p_user_id
    AND organization_id = v_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found in your organisation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM auth.users
    WHERE LOWER(email) = v_email AND id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'An account with email "%" already exists', v_email;
  END IF;

  UPDATE auth.users
  SET email = v_email,
      raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('display_name', v_name),
      encrypted_password = CASE
        WHEN v_password IS NOT NULL THEN extensions.crypt(v_password, extensions.gen_salt('bf'))
        ELSE encrypted_password
      END,
      updated_at = now()
  WHERE id = p_user_id;

  UPDATE public.user_profiles
  SET display_name = v_name,
      email = v_email,
      role = p_role,
      status = p_status,
      updated_at = now()
  WHERE id = p_user_id
    AND organization_id = v_org_id
  RETURNING * INTO v_after;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_name, action, entity_type, entity_id,
    before_values, after_values, organization_id
  ) VALUES (
    v_uid,
    v_actor_name,
    'user_profile.updated',
    'user_profile',
    p_user_id::TEXT,
    to_jsonb(v_before),
    to_jsonb(v_after) || jsonb_build_object('password_changed', v_password IS NOT NULL),
    v_org_id
  );

  RETURN v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_user_account(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_user_account(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

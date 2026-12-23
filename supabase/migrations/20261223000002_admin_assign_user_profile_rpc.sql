-- ============================================================================
-- RPC for Org Admins to assign newly created user profiles to their org
-- (Fixes RLS silent 0-row update when user_profiles.organization_id is NULL)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_assign_user_profile(
  p_user_id UUID,
  p_role TEXT,
  p_display_name TEXT
)
RETURNS public.user_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_org_id UUID := public.current_user_org_id();
  v_admin_role TEXT := public.current_user_role();
  v_profile public.user_profiles;
BEGIN
  IF v_admin_role IS DISTINCT FROM 'admin' OR v_admin_org_id IS NULL THEN
    RAISE EXCEPTION 'Only active organisation admins can assign user profiles';
  END IF;

  IF p_role NOT IN ('admin', 'operator', 'viewer', 'employee') THEN
    RAISE EXCEPTION 'Invalid role: %', p_role;
  END IF;

  UPDATE public.user_profiles
  SET organization_id = v_admin_org_id,
      role = p_role,
      display_name = COALESCE(NULLIF(TRIM(p_display_name), ''), display_name),
      status = 'active',
      updated_at = now()
  WHERE id = p_user_id
    AND (organization_id IS NULL OR organization_id = v_admin_org_id)
  RETURNING * INTO v_profile;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found or belongs to another organisation';
  END IF;

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_assign_user_profile(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_user_profile(UUID, TEXT, TEXT) TO authenticated;

-- Backfill any existing user_profiles with NULL organization_id that were created by an admin
UPDATE public.user_profiles up
SET organization_id = al.organization_id,
    role = COALESCE(
      NULLIF(al.after_values ->> 'role', ''),
      up.role
    ),
    updated_at = now()
FROM public.audit_logs al
WHERE up.organization_id IS NULL
  AND al.action = 'user.created'
  AND al.entity_type = 'user_profile'
  AND al.entity_id = up.id::TEXT
  AND al.organization_id IS NOT NULL;

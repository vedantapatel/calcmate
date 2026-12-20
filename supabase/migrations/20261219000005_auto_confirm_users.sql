-- Auto-confirm users on registration so internal Admin/Employee onboarding
-- works immediately without requiring email verification links.

UPDATE auth.users
SET email_confirmed_at = now()
WHERE email_confirmed_at IS NULL;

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
  -- Auto-confirm email on signup
  IF NEW.email_confirmed_at IS NULL THEN
    UPDATE auth.users
    SET email_confirmed_at = now()
    WHERE id = NEW.id AND email_confirmed_at IS NULL;
  END IF;

  SELECT COUNT(*) INTO v_user_count FROM public.user_profiles;
  v_role := COALESCE(
    NEW.raw_app_meta_data ->> 'role',
    CASE WHEN v_user_count = 0 THEN 'admin' ELSE 'operator' END
  );
  IF v_role NOT IN ('admin', 'operator', 'viewer', 'employee') THEN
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

CREATE POLICY "Admins can update own organization"
  ON public.organizations FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    AND id = (SELECT organization_id FROM public.user_profiles WHERE id = (SELECT auth.uid()) AND status = 'active')
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    AND id = (SELECT organization_id FROM public.user_profiles WHERE id = (SELECT auth.uid()) AND status = 'active')
  );

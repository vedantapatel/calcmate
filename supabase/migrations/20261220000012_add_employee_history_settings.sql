-- Add admin-controlled employee history duration and view mode settings
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS employee_history_max_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS employee_history_view_mode text NOT NULL DEFAULT 'both'
    CHECK (employee_history_view_mode IN ('both', 'site_wise', 'material_wise'));

-- ============================================================================
-- Admin UI Customization, Dashboard Visibility & Role Access Control Config
-- ============================================================================

ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS ui_access_config JSONB NOT NULL DEFAULT '{}'::jsonb;

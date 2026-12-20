-- Add setting to control whether return entries are added back to roll stock
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS restock_returns_to_roll boolean NOT NULL DEFAULT true;

-- Add setting to make roll selection compulsory or optional when issuing material
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS require_roll_selection boolean NOT NULL DEFAULT false;

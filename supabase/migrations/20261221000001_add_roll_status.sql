-- Add active/inactive status to material_rolls
ALTER TABLE public.material_rolls
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive'));

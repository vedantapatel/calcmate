-- Add material_type column to pipe_specifications for categorizing materials
ALTER TABLE public.pipe_specifications
  ADD COLUMN IF NOT EXISTS material_type TEXT;

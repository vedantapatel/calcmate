-- Add optional package name and initial stock tracking to pipe_specifications
ALTER TABLE public.pipe_specifications
  ADD COLUMN IF NOT EXISTS package_name text,
  ADD COLUMN IF NOT EXISTS initial_weight_g numeric(12, 4),
  ADD COLUMN IF NOT EXISTS initial_length_ft numeric(12, 4);

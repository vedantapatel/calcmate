-- Add explicit completion status override on issue_transactions
ALTER TABLE public.issue_transactions
  ADD COLUMN IF NOT EXISTS is_completed boolean;

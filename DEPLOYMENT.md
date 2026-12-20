# Deployment, Backup & Production Readiness — UMIYA AIRCONDITIONER

## 1. Environment Variables
Copy `.env.example` to `.env.local` (and configure the same keys in Vercel Project Settings):
- `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Your Supabase anon/publishable key
- `SUPABASE_SERVICE_ROLE_KEY` — Server-only service role key (never expose with `NEXT_PUBLIC_`)
- `NEXT_PUBLIC_APP_NAME` — `UMIYA AIRCONDITIONER`
- `NEXT_PUBLIC_APP_URL` — Production URL (e.g. `https://umiya-ac.vercel.app`)

## 2. Supabase Database Setup
1. Create a new Supabase project.
2. Apply the migration in `supabase/migrations/20261219000001_initial_schema.sql` via the Supabase SQL Editor or `supabase db push`.
3. Verify RLS is enabled on all 8 tables in `public` (`app_settings`, `user_profiles`, `employees`, `pipe_specifications`, `pipe_calibration_revisions`, `issue_transactions`, `return_transactions`, `audit_logs`).
4. Register the first user via `/login` ("First-time setup? Register initial admin account"). The `on_auth_user_created` trigger automatically assigns the `admin` role to the first user.
5. Sign in as Admin and enter your **verified, business-measured** pipe specifications and grams-per-foot calibrations under **Pipe Settings**.

## 3. Vercel Deployment
1. Push repository to GitHub/GitLab.
2. Import project in Vercel, set all environment variables above.
3. Deploy (`npm run build`).
4. Verify `/api/health` returns `{"status":"ok","supabaseConfigured":true}`.

## 4. Backup & Restore Procedure
- **Automated Backups**: Enable Supabase Daily Backups (Pro plan Point-in-Time Recovery recommended for production).
- **Manual Logical Backup**:
  ```bash
  pg_dump "$SUPABASE_DB_URL" --schema=public --no-owner --no-acl -F c -f umiya_backup_$(date +%Y%m%d).dump
  ```
- **Restore Verification**:
  1. Restore the dump into a staging Supabase project (`pg_restore --clean --if-exists -d "$STAGING_DB_URL" umiya_backup_YYYYMMDD.dump`).
  2. Verify row counts in `employees`, `pipe_calibration_revisions`, `issue_transactions`, `return_transactions`, and `audit_logs`.
  3. Confirm a sample historical issue's `grams_per_foot_snapshot` and `calculated_length_ft` match production.

## 5. Production Readiness Checklist
- [x] Decimal.js arithmetic used for all weight/length/calibration calculations
- [x] PostgreSQL `NUMERIC` columns (no floating point)
- [x] Immutable calibration snapshots on every `issue_transactions` and `return_transactions` row
- [x] Atomic PL/pgSQL RPCs with `idempotency_key` duplicate protection
- [x] Row Level Security (RLS) enabled on all `public` tables
- [x] Server-side role checks (`admin`, `operator`, `viewer`) on all Server Actions
- [x] Audit logging for master data, calibrations, transactions, and reversals
- [ ] Live Supabase project connected & `.env.local` populated
- [ ] Business-verified pipe calibrations entered by Admin
- [ ] Backup & restore tested on staging database

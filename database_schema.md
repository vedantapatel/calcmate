# Database Schema — UMIYA AIRCONDITIONER

All monetary/business measurements use `NUMERIC(14, 4)` or `NUMERIC(12, 4)` — **never** `FLOAT` or `DOUBLE PRECISION`. All timestamps are stored as `TIMESTAMPTZ` in UTC.

## Tables

### 1. `app_settings` (Singleton configuration row)
- `id` `INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1)`
- `business_name` `TEXT NOT NULL DEFAULT 'UMIYA AIRCONDITIONER'`
- `timezone` `TEXT NOT NULL DEFAULT 'Asia/Kolkata'`
- `scale_resolution_g` `NUMERIC(10, 4) NOT NULL DEFAULT 1.0000 CHECK (scale_resolution_g > 0)`
- `return_tolerance_g` `NUMERIC(10, 4) NOT NULL DEFAULT 5.0000 CHECK (return_tolerance_g >= 0)`
- `display_precision_ft` `INTEGER NOT NULL DEFAULT 2 CHECK (display_precision_ft BETWEEN 1 AND 4)`
- `updated_by` `UUID REFERENCES auth.users(id)`
- `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`

### 2. `user_profiles`
- `id` `UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
- `email` `TEXT NOT NULL`
- `display_name` `TEXT NOT NULL`
- `role` `TEXT NOT NULL CHECK (role IN ('admin', 'operator', 'viewer'))`
- `status` `TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive'))`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`

### 3. `employees`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `employee_code` `TEXT NOT NULL UNIQUE`
- `full_name` `TEXT NOT NULL`
- `phone` `TEXT`
- `joining_date` `DATE`
- `status` `TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive'))`
- `notes` `TEXT`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`

### 4. `pipe_specifications`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `pipe_code` `TEXT NOT NULL UNIQUE`
- `pipe_name` `TEXT NOT NULL`
- `outside_diameter_mm` `NUMERIC(8, 3)`
- `wall_thickness_mm` `NUMERIC(8, 3)`
- `material_grade` `TEXT`
- `status` `TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive'))`
- `notes` `TEXT`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`

### 5. `pipe_calibration_revisions`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `pipe_specification_id` `UUID NOT NULL REFERENCES pipe_specifications(id) ON DELETE RESTRICT`
- `revision_number` `INTEGER NOT NULL`
- `grams_per_foot` `NUMERIC(12, 4) NOT NULL CHECK (grams_per_foot > 0)`
- `sample_weight_g` `NUMERIC(12, 4) CHECK (sample_weight_g > 0)`
- `sample_length_ft` `NUMERIC(12, 4) CHECK (sample_length_ft > 0)`
- `calibration_method` `TEXT NOT NULL CHECK (calibration_method IN ('manual', 'sample'))`
- `calibration_date` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- `is_active` `BOOLEAN NOT NULL DEFAULT false`
- `notes` `TEXT`
- `created_by` `UUID REFERENCES auth.users(id)`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- Partial unique index: `UNIQUE (pipe_specification_id) WHERE is_active = true` (guarantees at most one active calibration per pipe).
- Unique constraint: `UNIQUE (pipe_specification_id, revision_number)`.

### 6. `issue_transactions`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `transaction_number` `TEXT NOT NULL UNIQUE` (e.g., `ISS-20261219-0001`)
- `employee_id` `UUID NOT NULL REFERENCES employees(id) ON DELETE RESTRICT`
- `employee_name_snapshot` `TEXT NOT NULL`
- `pipe_specification_id` `UUID NOT NULL REFERENCES pipe_specifications(id) ON DELETE RESTRICT`
- `pipe_code_snapshot` `TEXT NOT NULL`
- `pipe_name_snapshot` `TEXT NOT NULL`
- `calibration_revision_id` `UUID NOT NULL REFERENCES pipe_calibration_revisions(id) ON DELETE RESTRICT`
- `grams_per_foot_snapshot` `NUMERIC(12, 4) NOT NULL CHECK (grams_per_foot_snapshot > 0)`
- `measurement_method` `TEXT NOT NULL CHECK (measurement_method IN ('direct', 'before_after'))`
- `original_input_unit` `TEXT NOT NULL CHECK (original_input_unit IN ('g', 'kg'))`
- `gross_weight_g` `NUMERIC(14, 4)`
- `tare_weight_g` `NUMERIC(14, 4)`
- `before_weight_g` `NUMERIC(14, 4)`
- `after_weight_g` `NUMERIC(14, 4)`
- `net_weight_g` `NUMERIC(14, 4) NOT NULL CHECK (net_weight_g > 0)`
- `calculated_length_ft` `NUMERIC(14, 4) NOT NULL CHECK (calculated_length_ft > 0)`
- `job_reference` `TEXT`
- `notes` `TEXT`
- `status` `TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed'))`
- `reversal_reason` `TEXT`
- `reversed_by` `UUID REFERENCES auth.users(id)`
- `reversed_at` `TIMESTAMPTZ`
- `created_by` `UUID NOT NULL REFERENCES auth.users(id)`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- `idempotency_key` `UUID UNIQUE`

### 7. `return_transactions`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `transaction_number` `TEXT NOT NULL UNIQUE` (e.g., `RET-20261219-0001`)
- `issue_transaction_id` `UUID NOT NULL REFERENCES issue_transactions(id) ON DELETE RESTRICT`
- `employee_id` `UUID NOT NULL REFERENCES employees(id) ON DELETE RESTRICT`
- `original_input_unit` `TEXT NOT NULL CHECK (original_input_unit IN ('g', 'kg'))`
- `returned_weight_g` `NUMERIC(14, 4) NOT NULL CHECK (returned_weight_g > 0)`
- `returned_length_ft` `NUMERIC(14, 4) NOT NULL CHECK (returned_length_ft > 0)`
- `grams_per_foot_snapshot` `NUMERIC(12, 4) NOT NULL CHECK (grams_per_foot_snapshot > 0)`
- `notes` `TEXT`
- `status` `TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed'))`
- `reversal_reason` `TEXT`
- `reversed_by` `UUID REFERENCES auth.users(id)`
- `reversed_at` `TIMESTAMPTZ`
- `created_by` `UUID NOT NULL REFERENCES auth.users(id)`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- `idempotency_key` `UUID UNIQUE`

### 8. `audit_logs`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `actor_user_id` `UUID REFERENCES auth.users(id)`
- `actor_name` `TEXT`
- `action` `TEXT NOT NULL`
- `entity_type` `TEXT NOT NULL`
- `entity_id` `TEXT NOT NULL`
- `before_values` `JSONB`
- `after_values` `JSONB`
- `reason` `TEXT`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`

## Indexes
- `idx_employees_status_name` on `employees(status, full_name)`
- `idx_pipe_specs_status_code` on `pipe_specifications(status, pipe_code)`
- `idx_calibrations_pipe_active` on `pipe_calibration_revisions(pipe_specification_id, is_active)`
- `idx_issues_employee_created` on `issue_transactions(employee_id, created_at DESC)`
- `idx_issues_pipe_created` on `issue_transactions(pipe_specification_id, created_at DESC)`
- `idx_issues_status_created` on `issue_transactions(status, created_at DESC)`
- `idx_returns_issue` on `return_transactions(issue_transaction_id)`
- `idx_returns_employee_created` on `return_transactions(employee_id, created_at DESC)`
- `idx_audit_logs_created` on `audit_logs(created_at DESC)`
- `idx_audit_logs_entity` on `audit_logs(entity_type, entity_id)`

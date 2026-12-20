# Testing Plan — UMIYA AIRCONDITIONER

## 1. Unit Tests (Vitest — `src/lib/calc/__tests__/copper.test.ts`)
Verify all pure domain calculation logic using `Decimal.js`:
- Direct weight calculation (`gross - tare`, zero tare, non-zero tare).
- Before/after roll calculation (`before - after`).
- `kg` to `g` conversion (`1 kg = 1000 g`) and precision preservation without intermediate rounding.
- Sample calibration calculation (`sample_weight_g / sample_length_ft`).
- Decimal feet and feet-and-inches conversion (`25.5 ft -> 25 ft 6 in`, `12 inches -> carries to next foot`).
- Rejection of invalid inputs: zero/negative weight, negative tare, tare >= gross, after >= before, zero/negative calibration, missing calibration.
- Return length calculation using original issue `grams_per_foot_snapshot` (never latest calibration).
- Excess return prevention with configurable `return_tolerance_g`.

## 2. Integration & Validation Tests (Vitest — `src/lib/validations/__tests__/`)
- Zod schemas for employees, pipe specifications, calibration revisions, issue transactions, return transactions, and settings.
- CSV export escaping and report reconciliation math (`Net Consumed = Issued - Returned`).

## 3. End-to-End Tests (Playwright — `tests/e2e/`)
Using clearly labelled test fixtures (`[TEST] ...`):
1. Calculator-only mode: select pipe, switch between Direct and Before/After, toggle g/kg, verify live decimal & ft-in readout, clear/reset.
2. Full business workflow (when connected to test Supabase instance):
   - Admin signs in.
   - Creates `[TEST]` employee and `[TEST]` pipe specification + calibration.
   - Operator calculates length and issues pipe to employee.
   - Operator records partial return and verifies remaining balance.
   - Excess return attempt is blocked.
   - Admin creates new calibration revision; old issue transaction retains original `grams_per_foot_snapshot` and `calculated_length_ft`.
   - Employee history and reports reconcile with transactions.
   - Role enforcement: operator cannot access `/users`, `/settings`, or `/audit-logs`.

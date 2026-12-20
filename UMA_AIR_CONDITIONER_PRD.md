# Product Requirements Document (PRD)

## Uma Air Conditioner — Copper Pipe Calculator & Employee Management System

**Document version:** 1.0  
**Product type:** Responsive business web application  
**Primary users:** Business owner, administrators, store operators  
**Primary objective:** Calculate copper-pipe length from measured weight and maintain reliable employee issue/return records.

---

## 1. Product Overview

Uma Air Conditioner supplies copper pipe to employees for installation and repair work. Copper pipe is commonly stored in circular coils, so measuring the length of a cut section directly is inconvenient. The business can instead calculate length from the measured copper weight, provided that a verified weight-per-foot calibration exists for each pipe specification.

The application will provide:

1. A fast copper weight-to-length calculator.
2. Pipe specification and calibration management.
3. Employee management.
4. Pipe issue and return transactions.
5. Employee-wise transaction history.
6. Reports, exports, access control, and audit logs.

This is a real business application. Correct calculations, data integrity, security, and traceability take priority over decorative features.

## 2. Goals and Success Criteria

### Goals

- Replace manual weight-to-length calculations.
- Reduce calculation and record-entry mistakes.
- Make it easy to record which employee received which pipe, when, and how much.
- Record partial or full returns of unused pipe.
- Allow authorized users to add, edit, deactivate, and recalibrate pipe specifications.
- Preserve the calibration used for every historical transaction.
- Provide a fast, calculator-first experience on desktop and mobile.

### Success criteria

The application is ready for a controlled business pilot when:

- Calculations pass independently verified test cases.
- All configured pipes use business-verified calibration values.
- Issue and return records persist in the database.
- Previous transactions do not change when a pipe's calibration is updated.
- Users cannot access actions outside their assigned role.
- Reports reconcile with the underlying transactions.
- Backups and a restore procedure have been tested.

## 3. Scope

### Phase 1 — Core release

- Authentication and role-based access.
- Dashboard.
- Calculator-only mode.
- Employee management.
- Pipe specification management.
- Calibration revision management.
- Employee pipe issue records.
- Pipe return records, including partial returns.
- Employee transaction history.
- Basic reports and CSV export.
- Audit logging for sensitive actions.
- Responsive desktop, tablet, and mobile UI.

### Phase 2 — Future enhancements

- Physical inventory and stock ledger.
- Roll/batch identification and tracking.
- QR/barcode labels.
- Job/work-order management.
- Supplier and purchase management.
- Multi-branch support.
- Advanced analytics and scheduled reports.

Do not silently expand Phase 1 into Phase 2. Keep the architecture extensible, but deliver the core workflows first.

## 4. User Roles and Permissions

### Owner / Administrator

Full access to all modules, including:

- User and role management.
- Employee and pipe master data.
- Calibration revisions.
- Issue and return transactions.
- Reports and exports.
- Audit logs and application settings.

### Operator / Staff

May be allowed to:

- Use the calculator.
- View active employees and pipe specifications.
- Create issue transactions.
- Create return transactions.
- View permitted transaction histories.

Operators must not be able to change pipe calibration, manage users, or silently edit/delete historical transactions.

### Read-only user (optional)

May view only the employees, transactions, and reports explicitly permitted by an administrator.

All permissions must be enforced on the server and in database policies. Hiding a button in the UI is not security.

## 5. Core Business Rules and Calculation Logic

### 5.1 Units

Use grams (g) and feet (ft) as the canonical internal calculation units. Accept kilograms (kg) as an input convenience and convert to grams before calculation:

`1 kg = 1000 g`

Store the original user-entered value and unit where useful for auditability, along with normalized values used by the calculation.

### 5.2 Length calculation

For a calibrated pipe specification:

`Length (ft) = Net Copper Weight (g) / Calibrated Weight per Foot (g/ft)`

Example only:

- Net copper weight: 2,500 g
- Calibrated weight: 100 g/ft
- Calculated length: 25 ft

The values above are illustrative only. Do not insert them as real production configuration values.

### 5.3 Supported weighing methods

**Method A — Direct weight**

`Net Copper Weight = Gross Measured Weight - Tare Weight`

Use tare only when the measured gross weight includes a known non-copper component, such as a spool/container. If the scale reading is already the net copper weight, tare must be zero.

**Method B — Before/after roll weight**

`Net Copper Weight Issued = Before Roll Weight - After Roll Weight`

This method is valid only when the same spool/core and all non-copper components remain unchanged between measurements. The UI must explain this requirement. If the roll setup changes, the operator must use an appropriate verified tare method instead.

### 5.4 Returns and net consumption

For an issue transaction:

`Returned Weight Total = Sum of valid return weights linked to the issue`

`Net Consumed Weight = Issued Net Weight - Returned Weight Total`

`Net Consumed Length = Issued Length - Returned Length Total`

Each return is converted to length using the **original issue's calibration snapshot**, not the latest pipe calibration. Do not allow total returns to exceed the outstanding issued quantity, subject to the configured scale precision and a documented tolerance policy.

### 5.5 Rounding and precision

- Use decimal arithmetic (for example, Decimal.js) rather than binary floating-point arithmetic for business calculations.
- Never round intermediate calculation values.
- Store sufficient precision for normalized weights, calibration values, and calculated lengths.
- Configure display precision separately from storage/calculation precision.
- Display both decimal feet and feet/inches where useful.
- Clearly label the result as a weight-derived calculated length, not a direct physical measurement.
- Make scale resolution and permitted tolerance configurable based on the actual weighing equipment.

### 5.6 Calibration responsibility

The application cannot make an unverified calibration accurate. Administrators must enter measured, business-verified grams per foot for each pipe specification. The app must never guess values from diameter or use generic internet values as production calibration.

## 6. Functional Requirements

### 6.1 Dashboard

Display a clear, calculator-first dashboard with:

- Prominent quick access to the calculator.
- Total active employees.
- Issue transaction count for a selected period.
- Total pipe weight/length issued.
- Total pipe weight/length returned.
- Net consumption.
- Recent transactions.
- Quick actions: Calculate, Issue Pipe, Record Return, Add Employee.

Dashboard figures must come from real database records and must respect the current user's permissions.

### 6.2 Copper Pipe Calculator

Inputs:

- Pipe specification selector (active specifications only by default).
- Weighing method selector.
- Weight input(s), with g/kg unit selector.
- Optional tare input for direct-weight method.
- Optional display precision setting.

For before/after mode, capture both readings and show a clear explanation that the same spool/core and non-copper components must remain unchanged.

Results:

- Selected pipe name/code and size details.
- Active calibration value (g/ft) and calibration revision/date.
- Entered readings and normalized gram values.
- Tare amount, if applicable.
- Net copper weight.
- Calculated length in decimal feet.
- Calculated feet and inches.

Actions:

- Clear/reset.
- Calculate without saving.
- Continue to employee issue flow / Save Issue.

The result must update immediately after valid input changes without a full page reload. Do not save a transaction merely because a user is using calculator-only mode.

### 6.3 Employee Management

Employee fields:

- Unique employee code.
- Full name.
- Phone number (optional).
- Joining date (optional).
- Active/inactive status.
- Notes (optional).
- Created and updated timestamps.

Features:

- Add and edit employee.
- Search and filter employees.
- View employee profile and full transaction history.
- Deactivate employee.

Do not permanently delete employees linked to transactions. Deactivation must preserve historical records.

### 6.4 Pipe Specification Management

Pipe specification fields:

- Unique pipe code.
- Display name.
- Outside diameter (mm).
- Wall thickness (mm), if known/used by the business.
- Material grade/type (optional).
- Active/inactive status.
- Notes.

Features:

- Add specification.
- Edit descriptive fields.
- Deactivate specification.
- Search/filter specifications.
- View calibration history.

Do not infer grams per foot from diameter or wall thickness. Grams per foot must come from a verified calibration revision.

### 6.5 Calibration Management

Each pipe specification may have multiple immutable calibration revisions.

Calibration fields:

- Pipe specification ID.
- Grams per foot.
- Calibration date/time.
- Sample weight in grams (optional).
- Known sample length in feet (optional).
- Calibration method/source.
- Notes.
- Created by.

Supported entry methods:

1. Manually enter a verified grams-per-foot value.
2. Calculate it from a known sample:

   `Grams per Foot = Sample Weight (g) / Known Sample Length (ft)`

Validation:

- Sample weight and sample length must be positive.
- Calibration value must be positive.
- Require an explicit confirmation before a new revision becomes active.
- Maintain a record of who created the revision and when.

When a new calibration becomes active, use it for new calculations only. Existing transactions must retain their original snapshots.

### 6.6 Pipe Issue Transactions

Issue workflow:

1. Select employee.
2. Select pipe specification.
3. Select weighing method.
4. Enter required readings and units.
5. Review calculated weight and length.
6. Optionally enter a job/work reference and notes.
7. Confirm and save.

Store:

- Unique transaction ID/number.
- Employee ID and employee display-name snapshot.
- Pipe specification ID and descriptive snapshot.
- Calibration revision ID and grams-per-foot snapshot.
- Weighing method.
- Original input readings and units.
- Normalized gross/tare/before/after values as applicable.
- Net copper weight in grams.
- Calculated length in feet.
- Operator/user ID.
- Job reference and notes.
- Created timestamp.
- Status.

The server must recompute and validate the calculation before saving. Use a database transaction for related writes. Prevent duplicate submissions with an idempotency key or equivalent mechanism.

After a confirmed save, show a concise receipt/confirmation with transaction ID, employee, pipe, weight, length, calibration value, and timestamp.

### 6.7 Pipe Return Transactions

Return workflow:

1. Select employee.
2. Show eligible issue transactions with outstanding quantity.
3. Select the original issue transaction.
4. Enter returned copper weight and unit.
5. Calculate returned length using the original issue's calibration snapshot.
6. Review and confirm.
7. Save the return.

Support multiple partial returns against one issue.

Store:

- Return transaction ID.
- Original issue transaction ID.
- Employee ID.
- Returned weight in grams.
- Returned length in feet.
- Original calibration snapshot used.
- Operator ID.
- Timestamp and notes.

Validate employee/issue association and prevent return totals from exceeding the outstanding issue amount. Use a consistent tolerance policy based on scale resolution. Preserve each return as its own record.

### 6.8 Employee History

Employee profile/history must show:

- Employee details and status.
- Total issues.
- Total issued weight and length.
- Total returned weight and length.
- Net consumption.
- Outstanding issued amount, where applicable.

Transaction table columns:

- Date/time.
- Transaction ID/type.
- Pipe specification.
- Issued weight and length.
- Returned weight and length.
- Net consumption.
- Operator.
- Job reference.
- Status.

Include date range, pipe, transaction type, and text search filters. Use server-side pagination. Provide CSV export and a print-friendly report.

### 6.9 Reports

Provide:

- Employee-wise issues, returns, and net consumption.
- Pipe-specification-wise usage.
- Daily/weekly/monthly summaries.
- Custom date-range reports.
- Issue-versus-return comparison.

All totals must be computed from persisted transactions using the same business rules as the employee history. Provide CSV export and print-friendly output. PDF export may be added if it can be implemented reliably.

### 6.10 User Management and Settings

Administrator-only features:

- Invite/create users.
- Assign roles.
- Activate/deactivate accounts.
- Configure weighing scale resolution and display precision.
- Configure business name, logo, and timezone.

Use the business's configured timezone consistently for display and reporting. Store timestamps in UTC.

### 6.11 Audit Logs and Transaction Corrections

Record sensitive events, including:

- Employee created/edited/deactivated.
- Pipe specification created/edited/deactivated.
- Calibration created/activated.
- Issue and return created.
- Transaction correction/reversal.
- User/role changes.

Audit entries should include actor, timestamp, action, entity type/ID, and relevant before/after values where appropriate.

Do not silently edit or hard-delete posted transactions. Provide an administrator-controlled correction/reversal workflow that preserves the original record and records the reason, actor, and timestamp.

## 7. Data Model (Logical)

Use a relational PostgreSQL schema with appropriate foreign keys, indexes, constraints, and timestamps.

### employees

- id (UUID, primary key)
- employee_code (unique)
- full_name
- phone (nullable)
- joining_date (nullable)
- status
- notes (nullable)
- created_at
- updated_at

### pipe_specifications

- id (UUID, primary key)
- pipe_code (unique)
- pipe_name
- outside_diameter_mm (nullable if not applicable)
- wall_thickness_mm (nullable)
- material_grade (nullable)
- status
- notes (nullable)
- created_at
- updated_at

### pipe_calibration_revisions

- id (UUID, primary key)
- pipe_specification_id (foreign key)
- revision_number
- grams_per_foot (positive decimal)
- sample_weight_g (nullable)
- sample_length_ft (nullable)
- calibration_method
- calibration_date
- notes (nullable)
- created_by
- created_at
- is_active (or equivalent active-revision reference)

Ensure one clearly defined active calibration per pipe specification. Preserve old revisions.

### issue_transactions

- id (UUID, primary key)
- transaction_number (unique)
- employee_id (foreign key)
- employee_name_snapshot
- pipe_specification_id (foreign key)
- pipe_code_snapshot
- pipe_name_snapshot
- calibration_revision_id (foreign key/reference)
- grams_per_foot_snapshot (positive decimal)
- measurement_method
- original_input_unit
- gross_weight_g (nullable)
- tare_weight_g (nullable)
- before_weight_g (nullable)
- after_weight_g (nullable)
- net_weight_g (positive decimal)
- calculated_length_ft (positive decimal)
- created_by
- job_reference (nullable)
- notes (nullable)
- status
- created_at
- idempotency_key (unique where applicable)

### return_transactions

- id (UUID, primary key)
- transaction_number (unique)
- issue_transaction_id (foreign key)
- employee_id (foreign key)
- returned_weight_g (positive decimal)
- returned_length_ft (positive decimal)
- grams_per_foot_snapshot (positive decimal)
- created_by
- notes (nullable)
- status
- created_at
- idempotency_key (unique where applicable)

### user_profiles

- id (linked to authentication user)
- display_name
- role
- status
- created_at
- updated_at

### audit_logs

- id (UUID, primary key)
- actor_user_id
- action
- entity_type
- entity_id
- before_values (JSONB, nullable)
- after_values (JSONB, nullable)
- reason (nullable)
- created_at

Use numeric/decimal database types with intentional precision and scale. Do not use floating point database columns for business weights, calibration, or lengths.

## 8. UI/UX Requirements

### Visual direction

Create a premium, modern, restrained industrial-business SaaS interface:

- Warm white / light neutral surfaces.
- Deep navy or graphite typography.
- Restrained copper accent color.
- Clear hierarchy and generous spacing.
- Premium typography and consistent iconography.
- Readable data tables and forms.
- Subtle transitions only where they improve feedback.
- Strong contrast and accessible focus states.

Avoid noisy gradients, unnecessary decoration, excessive animation, and dashboard clutter.

### Navigation

- Dashboard
- Calculator
- Employees
- Pipe Issues
- Pipe Returns
- History
- Pipe Settings
- Reports
- User Management (admin only)
- Settings (admin only)
- Audit Logs (admin only)

### Calculator-first experience

The main dashboard should make the calculator immediately available. The weight input and calculated length should be visually prominent. The user should be able to complete the common workflow with minimal navigation and clicks.

### Responsive behaviour

Support desktop, laptop, tablet, and mobile. On mobile, use touch-friendly controls, readable numeric inputs, and an appropriate navigation pattern. Tables should remain usable through responsive layouts or controlled horizontal scrolling.

### UX states

Design complete:

- Loading and skeleton states.
- Empty states.
- Validation errors.
- Save-in-progress state.
- Success confirmation.
- Network/database error state.
- Permission-denied state.

Never show success before the database confirms the operation.

## 9. Technical Architecture

Preferred stack:

- Next.js App Router.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- Lucide icons.
- Supabase PostgreSQL.
- Supabase Authentication.
- Supabase Row Level Security.
- Decimal.js or equivalent decimal arithmetic.
- Vercel deployment.

Requirements:

- Modular components and clear separation of UI, domain logic, and data access.
- One shared calculation/domain service with unit tests.
- Server-side validation and authorization for all writes.
- Supabase migrations committed to the repository.
- Environment variables documented in `.env.example`.
- No service-role key or secret exposed to browser code.
- Do not use localStorage as the authoritative database.
- If the repository already has a suitable stack, inspect it before changing architecture.

## 10. Performance Requirements

- Calculator results should update immediately on valid input changes.
- No full-page reload for ordinary calculator interactions.
- Avoid unnecessary network calls and component re-renders.
- Use database indexes for common filters and joins.
- Use server-side pagination for large histories.
- Debounce text search where appropriate.
- Load nonessential report data only when requested.
- Keep the interface responsive while saving or loading data.

Do not sacrifice correctness, authorization, or auditability for perceived speed.

## 11. Testing Requirements

### Unit tests

- Direct-weight calculation.
- Tare subtraction.
- Before/after calculation.
- kg-to-g conversion.
- Sample calibration calculation.
- Decimal precision and display formatting.
- Invalid/zero/negative weights.
- Invalid/zero calibration.
- Return conversion using original calibration.

### Integration tests

- Create employee.
- Create pipe specification and calibration.
- Create issue transaction.
- Create multiple partial returns.
- Prevent excess returns.
- Calibration update does not change old transactions.
- Role and permission enforcement.
- Audit log creation.
- Report totals reconcile with transaction records.
- Duplicate submission protection.

### End-to-end tests

Test the complete workflow:

1. Administrator signs in.
2. Creates an employee.
3. Creates a pipe specification and verified calibration.
4. Operator calculates a pipe length.
5. Operator records an issue for the employee.
6. Operator records a partial return.
7. Employee history shows correct issued, returned, and net figures.
8. Administrator creates a new calibration revision.
9. Old transaction still shows its original calibration and length.

Use clearly marked test fixtures. Never seed fabricated calibration values into production.

## 12. Reliability, Backup, and Deployment

- Configure database backups appropriate to the selected Supabase plan and business needs.
- Document backup frequency, retention, and restore steps.
- Verify a restore before production use.
- Provide deployment instructions for Vercel and Supabase.
- Provide a production readiness checklist.
- Add monitoring/error reporting appropriate to the deployment.
- Handle database failures without losing or falsely confirming transactions.

## 13. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Incorrect grams-per-foot value | Require verified calibration and record calibration history. |
| Spool/core changes between before/after readings | Explain the same-spool requirement and validate workflow inputs. |
| Calibration edited after an issue | Store immutable calibration and pipe snapshots on every issue. |
| Incorrect return allocation | Link each return to the original issue and validate outstanding quantity. |
| Accidental duplicate issue | Use idempotency protection and database constraints. |
| Unauthorized data changes | Server-side role checks, RLS, and audit logs. |
| Device scale resolution differs | Configure scale resolution/tolerance and test with actual equipment. |
| Data loss | Configure and test backups and restore procedures. |

## 14. Assumptions and Open Business Decisions

The following must be confirmed during setup, not guessed by the developer:

- Actual pipe specifications used by Uma Air Conditioner.
- Verified grams-per-foot calibration for each specification.
- Weighing scale units and resolution (for example, 1 g or 5 g increments).
- Whether tare weight is needed for the shop's normal weighing process.
- Whether the same spool/core remains in place for before/after measurements.
- Employee and operator account policy.
- Business timezone and report date boundaries.
- Whether operators may view all employees' histories or only selected records.
- Return tolerance policy based on scale precision.

## 15. Definition of Done

A module is complete only when:

- Its UI is implemented and responsive.
- Its backend and database workflow are connected.
- Server-side validation and authorization are in place.
- Loading, empty, success, and error states are handled.
- Relevant automated tests pass.
- No fake buttons or nonfunctional controls remain.
- Documentation is updated.

The product is complete for Phase 1 only when all Phase 1 workflows are implemented, integrated, and verified against the acceptance criteria above.

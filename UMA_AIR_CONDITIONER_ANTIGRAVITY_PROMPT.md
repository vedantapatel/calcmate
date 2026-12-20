# Google Antigravity Master Prompt

## Project: Uma Air Conditioner — Copper Pipe Calculator & Employee Management Web App

You are acting as a senior product engineer, full-stack architect, database engineer, UI/UX designer, security engineer, and QA engineer.

Build a complete, production-oriented business web application for **Uma Air Conditioner**. The application will calculate copper pipe length from weight and maintain employee pipe issue/return history.

This is a real business workflow, not a static mockup, toy project, or frontend-only prototype. Prioritize calculation correctness, data integrity, access control, traceability, and usability.

The detailed product requirements are in `UMA_AIR_CONDITIONER_PRD.md`. Read that file completely before implementation and treat it as the source of truth. If it is not present in the workspace, ask the user to add it or create it from the PRD supplied separately. Do not silently omit requirements.

---

## 1. Understand the Business Logic First

Copper pipe is stored in circular coils and is inconvenient to measure physically. The business calculates length using a verified grams-per-foot value for each pipe specification.

Core formula:

`Length (ft) = Net Copper Weight (g) / Calibrated Weight per Foot (g/ft)`

Support both measurement methods:

**Direct weight**

`Net Copper Weight = Gross Weight - Tare Weight`

**Before/after roll weight**

`Net Copper Weight Issued = Before Roll Weight - After Roll Weight`

The before/after method is valid only when the same spool/core and all non-copper components remain unchanged between readings. Explain this in the UI.

For returns:

`Net Consumed = Total Issued - Total Returned`

Every issue and its returns must use the calibration snapshot saved on the original issue. A later calibration change must never change historical results.

Never invent grams-per-foot values, infer them from diameter, or use example values as production data. Real calibration values must be entered and verified by the business.

---

## 2. Inspect the Workspace Before Changing It

Before writing code:

1. Inspect the existing repository, framework, dependencies, and current implementation.
2. Identify existing conventions and reusable components.
3. Read the PRD fully.
4. Identify missing credentials, business decisions, and integration blockers.
5. Do not overwrite or replace a working architecture without explaining why.

Create or update these planning documents:

- `implementation_plan.md`
- `architecture.md`
- `database_schema.md`
- `testing_plan.md`

Summarize the implementation phases and important assumptions. Then begin implementation; do not stop after producing a plan or a design preview.

---

## 3. Preferred Technology Stack

Use this stack unless the existing repository has a sound equivalent:

- Next.js App Router
- TypeScript
- Tailwind CSS
- shadcn/ui
- Lucide icons
- Supabase PostgreSQL
- Supabase Authentication
- Supabase Row Level Security
- Decimal.js or an equivalent decimal arithmetic library
- Vercel deployment

Use a modular architecture with clear separation between UI components, business logic, validation, and database access.

Do not build a frontend-only app. Do not use localStorage as the permanent business database. Use database migrations and document environment variables in `.env.example`.

If Supabase credentials are unavailable, implement the integration structure and clearly document the exact setup required. Do not pretend authentication, persistence, or deployment has been verified when it has not.

---

## 4. Premium UI/UX Direction

Create a polished, premium, modern industrial-business SaaS interface for Uma Air Conditioner.

Visual direction:

- Warm white and neutral surfaces.
- Deep navy or graphite typography.
- Restrained copper accent colour.
- Clear hierarchy, generous spacing, and consistent alignment.
- Excellent typography and readable data tables.
- Large, highly legible numeric calculator output.
- Subtle shadows and restrained transitions.
- Accessible contrast, keyboard focus, and touch targets.

Avoid:

- Generic-looking templates.
- Excessive gradients or bright colours.
- Crowded dashboards.
- Unnecessary animations.
- Decorative elements that reduce clarity.

The app must be responsive across desktop, laptop, tablet, and mobile. On desktop, use a clear sidebar. On mobile, use an appropriate compact navigation pattern.

The calculator is the primary product experience. It must be immediately accessible from the dashboard and require as few steps as practical.

---

## 5. Required Application Modules

Implement the following modules from the PRD:

1. Dashboard
2. Copper Pipe Calculator
3. Employee Management
4. Pipe Issue Management
5. Pipe Return Management
6. Employee History
7. Pipe Specifications
8. Pipe Calibration Management
9. Reports and CSV export
10. User Management
11. Application Settings
12. Audit Logs

Respect role permissions. Do not expose admin-only navigation or actions to operators, and do not rely on UI hiding as the only security control.

---

## 6. Calculator Requirements

Build a fast, calculator-first screen with:

- Pipe specification selector.
- Active calibration value shown clearly in g/ft.
- Direct-weight and before/after-roll methods.
- g/kg input units.
- Optional tare input for direct weighing.
- Live calculation result.
- Decimal feet and feet/inches display.
- Clear/reset action.
- Calculator-only mode.
- Action to continue to an employee issue.

Use a shared calculation service and decimal arithmetic. Do not round intermediate results. Validate inputs on the server again before saving.

Reject missing calibration, zero or negative weights, invalid tare, and after-weight greater than before-weight. Configure display precision separately from stored precision.

The UI must make it obvious that the result is a weight-derived calculated length, not a direct measurement.

---

## 7. Pipe Specifications and Calibration

Administrators must be able to add, edit, search, and deactivate pipe specifications.

Capture the applicable pipe details, such as code, name, outside diameter, wall thickness, material grade, status, and notes.

Manage calibration as versioned revisions. Support:

1. Manual entry of a verified grams-per-foot value.
2. Sample calibration using known sample length and measured sample weight:

   `Grams per Foot = Sample Weight (g) / Known Sample Length (ft)`

Store revision date, method, creator, sample details, and notes. Require positive values and an explicit activation action.

Never modify or delete old calibration revisions that are referenced by historical transactions. New calibration applies only to future calculations.

Do not seed production with fabricated pipe specifications or calibration values. Use obviously labelled test fixtures only in development/test environments.

---

## 8. Employees and Issue Workflow

Employee fields and lifecycle must follow the PRD. Deactivate employees rather than deleting employees who have transactions.

Issue workflow:

1. Select employee.
2. Select pipe specification.
3. Select weighing method.
4. Enter readings and units.
5. Show net weight and calculated length.
6. Optionally enter job reference/notes.
7. Review and confirm.
8. Save the transaction.

Persist all input values, normalized values, employee and pipe snapshots, calibration revision and value, calculated weight/length, operator, timestamp, and transaction status.

Recalculate on the trusted server before saving. Use an atomic database operation for related writes. Prevent accidental duplicate submission with idempotency protection.

Show a transaction receipt only after the database confirms success. If a save fails, show an actionable error and do not claim that it was saved.

---

## 9. Returns and Employee History

A return must link to its original issue. Support multiple partial returns.

Calculate returned length using the original issue's calibration snapshot, not the current calibration. Prevent returned totals from exceeding the outstanding issued quantity, using a documented tolerance based on the actual scale resolution.

Employee history must show:

- Issue and return dates.
- Pipe specification.
- Issued weight and length.
- Returned weight and length.
- Net consumption.
- Outstanding quantity where relevant.
- Operator, job reference, and transaction status.

Add date, pipe, transaction type, and text filters. Use server-side pagination for large histories. Include CSV export and print-friendly views.

---

## 10. Reports

Build reports for:

- Employee-wise issues, returns, and net consumption.
- Pipe-wise usage.
- Daily, weekly, monthly, and custom date range summaries.
- Total issued versus returned.

Reports must derive from persisted records and reconcile with employee history. Do not use hardcoded demo totals. Add CSV export and a print-friendly layout. Implement PDF export only if the output can be generated and verified reliably.

---

## 11. Database, Security, and Auditability

Implement the relational schema described in the PRD, including:

- employees
- pipe_specifications
- pipe_calibration_revisions
- issue_transactions
- return_transactions
- user_profiles
- audit_logs

Use PostgreSQL numeric/decimal types for business values, appropriate constraints, indexes, foreign keys, and timestamps.

Security requirements:

- Authentication for all business data.
- Server-side role checks.
- Supabase Row Level Security policies.
- No secrets in browser code.
- No service-role key exposed to the client.
- Protected routes and server operations.
- Audit sensitive actions.
- Deactivate important master records instead of deleting them.
- Do not silently edit or hard-delete posted transactions.
- Use administrator-controlled correction/reversal records with reason and audit trail.

Store timestamps in UTC and display them in the configured business timezone.

---

## 12. Performance and Reliability

Make the application feel fast without weakening correctness:

- Immediate client-side calculator feedback.
- No full-page reload for normal calculator use.
- Optimized queries and indexes.
- Server-side pagination.
- Debounced search.
- Avoid unnecessary re-renders and requests.
- Lazy-load nonessential report data.
- Handle loading, empty, validation, permission, and network-error states.
- Never show a successful save until the database confirms it.

Add and document database backup and restoration procedures. Verify a restore before declaring the app production-ready.

---

## 13. Testing Is Mandatory

Write unit, integration, and end-to-end tests.

At minimum, test:

- Direct weight calculation.
- Tare subtraction.
- Before/after roll calculation.
- kg-to-g conversion.
- Sample calibration calculation.
- Decimal precision and display rounding.
- Invalid/zero/negative values.
- Different pipe calibrations.
- Calibration revision changes.
- Historical snapshot immutability.
- Issue creation.
- Multiple partial returns.
- Excess return prevention.
- Employee history totals.
- Reports reconciliation.
- Role and RLS permissions.
- Duplicate submission protection.
- Audit log creation.

End-to-end test the complete workflow: administrator creates employee and pipe calibration, operator issues pipe, operator records a partial return, history calculates net consumption, and administrator updates calibration without changing the old issue.

Use test fixtures clearly labelled as test data. Never mix fabricated configurations with production data.

Do not mark a module complete merely because its screen exists. A feature is complete only when its UI, database workflow, validation, authorization, error states, and relevant tests work.

---

## 14. Implementation Phases

### Phase 1 — Repository analysis and planning

Inspect the project, read the PRD, identify blockers, and create/update the planning documents. Do not overwrite a suitable existing setup without justification.

### Phase 2 — Foundation

Set up the application structure, design tokens, reusable components, Supabase integration, authentication, migrations, and role model.

### Phase 3 — Core data and calculator

Implement employee and pipe specification management, calibration revisions, and the tested decimal calculation service. Build the calculator UI.

### Phase 4 — Transactions

Implement issue workflow, return workflow, employee history, immutable snapshots, idempotency, and audit logging.

### Phase 5 — Reports and hardening

Implement reports, CSV export, permissions, RLS policies, validation, responsive polish, and error handling.

### Phase 6 — QA and deployment preparation

Run unit, integration, and end-to-end tests. Fix critical issues. Prepare `.env.example`, migrations, setup instructions, backup/restore instructions, and Vercel/Supabase deployment documentation.

After each phase, summarize what is genuinely complete, what tests were run, and what remains blocked. Continue implementing rather than stopping at a plan or mockup.

---

## 15. Final Delivery Requirements

Deliver:

- A working responsive application.
- Clean, maintainable TypeScript code.
- Database schema and migrations.
- Authentication and enforced role permissions.
- Complete calculator, employee, pipe, issue, return, and history workflows.
- Reports and CSV export.
- Automated tests for critical business rules.
- `.env.example` without real secrets.
- Setup and deployment documentation.
- Backup and restore instructions.
- A production readiness checklist.

Be transparent about any feature that is incomplete or unverified. Do not claim the application is production-ready until critical calculations, security, persistence, backup/restore, and end-to-end workflows have been tested.

**The intended primary workflow is:**

`Open App → Select Pipe → Enter Weight → See Calculated Length → Select Employee → Review → Save Issue`

The app should feel as simple as a calculator while maintaining the data integrity and traceability required by a real business.

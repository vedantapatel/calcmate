# System Architecture — UMIYA AIRCONDITIONER

## 1. Technology Stack
- **Framework**: Next.js 16+ (App Router, React Server Components, Server Actions / Route Handlers)
- **Language**: TypeScript (strict mode)
- **Styling & UI**: Tailwind CSS, custom shadcn/ui-compatible accessible primitives, Lucide React icons
- **Animations**: Framer Motion (`framer-motion`) with `prefers-reduced-motion` support and GPU-composited transitions
- **Arithmetic**: `decimal.js` for all weight, calibration, and length math
- **Validation**: `zod` for client and server schema validation
- **Database & Auth**: Supabase PostgreSQL, Supabase Auth (`@supabase/ssr`), Row Level Security (RLS), PL/pgSQL atomic RPCs
- **Testing**: Vitest (unit/domain tests), Playwright (E2E UI & workflow tests)
- **Deployment**: Vercel (Next.js) + Supabase (Managed Postgres & Auth)

## 2. Directory Structure
```text
src/
├── app/
│   ├── (auth)/login/              # Sign-in page
│   ├── (dashboard)/               # Authenticated app shell (Sidebar + Mobile Nav)
│   │   ├── page.tsx               # Calculator-first Dashboard
│   │   ├── calculator/            # Dedicated full-screen Calculator
│   │   ├── employees/             # Employee list + [id] profile/history
│   │   ├── issues/                # Pipe Issue workflow & list
│   │   ├── returns/               # Pipe Return workflow & list
│   │   ├── history/               # Global Transaction History
│   │   ├── pipes/                 # Pipe Specifications & Calibration Revisions
│   │   ├── reports/               # Reports & CSV/Print export
│   │   ├── users/                 # Admin: User & Role Management
│   │   ├── settings/              # Admin: Business & Scale Settings
│   │   └── audit-logs/            # Admin: Immutable Audit Trail
│   └── api/                       # Health check & CSV export endpoints
├── components/
│   ├── ui/                        # Accessible primitives (Button, Input, Card, Dialog, Badge, Skeleton, etc.)
│   ├── layout/                    # AppShell, Sidebar, MobileNav, TopBar
│   ├── calculator/                # CopperCalculator, AnimatedReadout, MethodSelector
│   └── ...                        # Feature-specific modular components
├── lib/
│   ├── calc/                      # Pure Decimal.js calculation & formatting engine
│   ├── validations/               # Zod schemas shared between client and server
│   ├── supabase/                  # browser.ts, server.ts, middleware.ts, types.ts
│   ├── actions/                   # Server Actions with auth, role checks, and audit logging
│   └── utils/                     # Timezone formatting, CSV generation, cn()
supabase/
└── migrations/                    # Versioned PostgreSQL schema, RLS, and atomic RPCs
```

## 3. Security & Data Integrity Model
1. **Authentication**: Next.js Middleware (`proxy.ts` / `middleware.ts`) refreshes Supabase SSR cookies and redirects unauthenticated users to `/login`.
2. **Authorization**:
   - **Database Layer (RLS)**: Every table in `public` has RLS enabled. Helper functions `public.current_user_role()` and `public.is_active_user()` check `user_profiles` using `(select auth.uid())`.
   - **Server Layer**: Every Server Action and Route Handler verifies `supabase.auth.getUser()`, loads `user_profiles`, and enforces role permissions (`admin`, `operator`, `viewer`) before executing.
   - **No Client Secrets**: `SUPABASE_SERVICE_ROLE_KEY` is never prefixed with `NEXT_PUBLIC_` and is only used in server-only admin user-provisioning routes.
3. **Atomic Writes & Idempotency**:
   - Issue and return transactions execute inside PostgreSQL `SECURITY INVOKER` / controlled RPC functions so that validation, sequence number generation, snapshot capture, and audit log insertion happen atomically.
   - Client generates a UUID `idempotency_key` per form submission attempt to prevent duplicate double-click/retry inserts.
4. **Immutable Snapshots**:
   - `issue_transactions` copies `employee_name_snapshot`, `pipe_code_snapshot`, `pipe_name_snapshot`, `calibration_revision_id`, and `grams_per_foot_snapshot`.
   - `return_transactions` uses the linked `issue_transactions.grams_per_foot_snapshot`.
   - Updating a pipe's active calibration never alters historical issue or return rows.

## 4. Performance Strategy
- Live calculator runs 100% client-side using the same `Decimal.js` module (`src/lib/calc/copper.ts`) with zero network round-trips per keystroke.
- Server-side pagination (`range(from, to)`) and indexed filters on `issue_transactions`, `return_transactions`, and `audit_logs`.
- Debounced search inputs (300ms) for employees, pipes, and transaction history.
- Lazy-loaded report aggregations computed via SQL/RPC only when requested.

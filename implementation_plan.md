# Implementation Plan — UMIYA AIRCONDITIONER (Uma Air Conditioner)

## Overview
Build a production-ready, calculator-first Copper Pipe Calculator & Employee Management web application for **UMIYA AIRCONDITIONER** (Uma Air Conditioner) using Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion, Decimal.js, and Supabase (PostgreSQL + Auth + RLS).

## Business & UX Priorities
1. **Calculation Accuracy & Traceability**: All copper weight-to-length calculations use `Decimal.js` (no IEEE-754 floating-point arithmetic for business values) and PostgreSQL `NUMERIC` columns. Every issue transaction stores an immutable snapshot of the pipe specification and `grams_per_foot` calibration revision.
2. **Calculator-First, Animated Industrial SaaS UI**: Warm white/neutral surfaces (`#FAF8F5`), deep navy/graphite typography (`#0F172A`), and restrained copper accents (`#B85D32` / `#C26B3E`), enhanced with fast, GPU-accelerated Framer Motion micro-interactions, animated numeric readouts, and instant live calculation without page reloads.
3. **Role-Based Security & Auditability**: Server-side role enforcement (`admin`, `operator`, `viewer`), Supabase RLS policies, idempotency keys on transactions, atomic database RPCs for issue/return writes, and immutable audit logs.
4. **No Fabricated Production Data**: Never seed fake copper pipe calibrations into production. Clearly separate test fixtures for automated testing.

## Phases

### Phase 1 — Repository Analysis & Planning
- Inspect workspace (`UMA_AIR_CONDITIONER_PRD.md`, `UMA_AIR_CONDITIONER_ANTIGRAVITY_PROMPT.md`).
- Produce `implementation_plan.md`, `architecture.md`, `database_schema.md`, and `testing_plan.md`.
- Identify dependencies and environment variables (`.env.example`).

### Phase 2 — Foundation & Design System
- Scaffold Next.js App Router + TypeScript + Tailwind CSS v4.
- Install `decimal.js`, `lucide-react`, `framer-motion`, `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `clsx`, `tailwind-merge`, `class-variance-authority`, `vitest`, `@playwright/test`.
- Configure design tokens, typography (`Plus Jakarta Sans`, `JetBrains Mono` for numeric readouts), custom animated UI primitives, and responsive sidebar/mobile navigation shell.
- Set up Supabase client/server/middleware helpers and authentication flow (Login, session refresh, role-based route protection).

### Phase 3 — Core Domain, Calculation Engine & Master Data
- Implement shared `src/lib/calc/copper.ts` domain service using `Decimal.js`:
  - Direct weight (`Net = Gross - Tare`)
  - Before/after roll (`Net = Before - After`)
  - `kg` to `g` conversion (`1 kg = 1000 g`)
  - Sample calibration (`g/ft = sample_weight_g / sample_length_ft`)
  - Decimal feet + feet & inches formatting
  - Scale resolution & return tolerance validation
- Build Copper Pipe Calculator UI (instant live calculation, method switcher, unit toggle, tare input, clear/reset, "Continue to Issue" handoff).
- Build Employee Management (CRUD, search/filter, deactivate-only policy for employees with transactions).
- Build Pipe Specifications & Calibration Revision Management (manual g/ft or sample-based, explicit activation confirmation, immutable history).

### Phase 4 — Transactions, History & Auditability
- Implement atomic Supabase PostgreSQL RPCs (`create_issue_transaction`, `create_return_transaction`, `reverse_transaction`) with idempotency keys and server-side recalculation.
- Build Pipe Issue workflow (select employee -> pipe -> method -> weights -> review -> save -> receipt).
- Build Pipe Return workflow (select employee -> eligible open issues -> partial/full return using original issue calibration snapshot -> tolerance check -> save).
- Build Employee History & Profile view (server-side pagination, date/pipe/type/search filters, CSV export, print-friendly view).
- Implement Audit Logs viewer (admin-only) and Admin Transaction Reversal/Correction workflow.

### Phase 5 — Dashboard, Reports, Settings & Hardening
- Build Calculator-First Dashboard with live KPIs (active employees, issue count, total issued, total returned, net consumption, recent transactions, quick actions).
- Build Reports module (Employee-wise, Pipe-wise, Daily/Weekly/Monthly/Custom range, Issue vs Return comparison, CSV export, print-friendly layout).
- Build Admin-only User Management & Application Settings (Business Name defaulting to `UMIYA AIRCONDITIONER`, timezone, scale resolution, display precision, return tolerance).
- Verify loading skeletons, empty states, error boundaries, and permission-denied states.

### Phase 6 — QA, Testing & Deployment Preparation
- Run unit tests (Vitest) covering all calculation edge cases.
- Run integration & E2E tests (Playwright) covering the full end-to-end business workflow.
- Document backup/restore procedures, Vercel + Supabase deployment steps, and a Production Readiness Checklist (`DEPLOYMENT.md`).

## Key Assumptions & Decisions
- **Business Name**: Default configured as `UMIYA AIRCONDITIONER` in application settings (editable by Admin).
- **Supabase Setup**: Migrations are authored cleanly in `supabase/migrations/`. If a live Supabase project is not yet linked via `.env.local`, the app will clearly surface setup status and never fake database persistence.
- **Timezone**: Timestamps stored in UTC (`timestamptz`) and formatted in the business timezone configured in `app_settings` (default `Asia/Kolkata`).

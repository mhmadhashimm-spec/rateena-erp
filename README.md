# Solar ERP — نظام ERP لشركات الطاقة الشمسية

Next.js (App Router) + PostgreSQL (Drizzle schema, raw-SQL engine) · Arabic RTL / English LTR · RBAC · Audit · Workflow engine.

## First run
Open the app → `/setup` creates the company profile and the **Super Admin** (no demo data is ever inserted).
Reference data created at setup: 14 roles, chart of accounts, default approval workflows, default settings, a main warehouse, integration channels.

## Architecture
- `src/db/schema.ts` – 70 related tables (CRM, sales, projects, inventory, procurement, accounting, HR, field, maintenance, documents, security).
  Apply with `npx drizzle-kit push`.
- `src/lib/resources.ts` – declarative resource registry (fields, validation rules, relations, permissions). Drives the generic
  REST API (`/api/r/[resource]`), forms, tables, filters, exports and detail pages.
- `src/lib/actions.ts` / `admin-actions.ts` – transactional business actions (`/api/actions/[name]`): quote→order→invoice, posting to the
  ledger, payments, goods receipt with serial numbers, stock moves/counts, project design & BOM, payroll, approvals, backups …
- `src/lib/posting.ts` – double-entry posting (idempotent per source document → no duplicate entries), stock movements (weighted-average cost, no negative stock).
- `src/lib/workflow.ts` – multi-step approval engine (who approves what, by amount threshold). `src/lib/automation.ts` – notifications & preventive-maintenance generation.
- `src/lib/reports.ts`, `src/lib/dashboard.ts` – live analytics (P&L, balance sheet, trial balance, cash flow, VAT, aging, profitability, inventory, suppliers, HR, team performance, period comparison).
- Security: scrypt password hashing, DB-backed httpOnly sessions, lockout + rate limits, per-module/per-action RBAC with per-user overrides,
  AES-256-GCM encryption for sensitive fields (national ID, bank account, integration tokens), audit log, login log, security headers, pg_dump backups/restore.
- Integrations: WhatsApp / Email / SMS channels store encrypted credentials and POST queued messages to your gateway webhook (`message_outbox`).
- Mobile-ready: every function is a JSON API; a native client only needs token auth added on top of `src/lib/auth.ts`.

## Environment
`DATABASE_URL` (required) · `APP_ENCRYPTION_KEY` (optional; otherwise a key file is generated in `storage/.enc_key` — back it up).

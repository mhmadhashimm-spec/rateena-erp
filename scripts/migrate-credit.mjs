#!/usr/bin/env node
/**
 * Idempotent migration: customer credit management (Phase 5).
 * - customers.credit_limit: max outstanding AR balance (0 = unlimited).
 *   Enforced when issuing sales invoices (finance.approve can override).
 * - customers.credit_days: per-customer payment terms in days
 *   (0 = use the global invoice_terms_days setting).
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-credit.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate-credit] DATABASE_URL not set — skipping");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS credit_limit numeric(15,2) NOT NULL DEFAULT 0");
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS credit_days integer NOT NULL DEFAULT 0");
  const r = await pool.query("SELECT count(*)::int AS n FROM customers WHERE credit_limit > 0");
  console.log(`[migrate-credit] ready — customers with a credit limit: ${r.rows[0].n}`);
} catch (e) {
  console.error("[migrate-credit] FAILED:", e.message);
  process.exit(1);
} finally {
  await pool.end();
}

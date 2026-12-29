#!/usr/bin/env node
/**
 * Idempotent migration: accounting periods (Phase 7).
 * accounting_periods rows mark month ranges closed; postEntry() refuses any
 * journal entry whose entry_date falls inside a closed period.
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-periods.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) { console.error("[migrate-periods] DATABASE_URL not set — skipping"); process.exit(0); }

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS accounting_periods (
      id serial PRIMARY KEY,
      period_key text NOT NULL UNIQUE,
      start_date date NOT NULL,
      end_date date NOT NULL,
      status text NOT NULL DEFAULT 'open',
      closed_by integer REFERENCES users(id),
      closed_at timestamptz,
      notes text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  const r = await pool.query("SELECT count(*)::int AS n FROM accounting_periods WHERE status='closed'");
  console.log(`[migrate-periods] ready — closed periods: ${r.rows[0].n}`);
} catch (e) {
  console.error("[migrate-periods] FAILED:", e.message);
  process.exit(1);
} finally { await pool.end(); }

#!/usr/bin/env node
/**
 * Idempotent migration: import costing (Phase 6).
 * import_costs: extra landed costs (freight/customs/insurance) per purchase
 * order, allocated pro-rata over received goods value when posted; the
 * allocation raises each product's average cost and hits Inventory vs the
 * paying cash/bank account (or AP when unpaid).
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-imports.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) { console.error("[migrate-imports] DATABASE_URL not set — skipping"); process.exit(0); }

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS import_costs (
      id serial PRIMARY KEY,
      number text NOT NULL UNIQUE,
      purchase_order_id integer NOT NULL REFERENCES purchase_orders(id),
      description text NOT NULL,
      amount numeric(15,2) NOT NULL DEFAULT 0,
      account_id integer REFERENCES accounts(id),
      cost_date date NOT NULL,
      status text NOT NULL DEFAULT 'draft',
      allocated_total numeric(15,2) NOT NULL DEFAULT 0,
      notes text,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  const r = await pool.query("SELECT count(*)::int AS n FROM import_costs");
  console.log(`[migrate-imports] ready — import_costs rows: ${r.rows[0].n}`);
} catch (e) {
  console.error("[migrate-imports] FAILED:", e.message);
  process.exit(1);
} finally { await pool.end(); }

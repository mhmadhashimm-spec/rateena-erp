#!/usr/bin/env node
/**
 * Idempotent migration: manufacturing workshop (Phase 3).
 * - product_boms: finished product -> components (qty per finished unit).
 * - production_orders: MO-YYYY-##### orders; materials issued to WIP,
 *   finished goods received back at BOM cost (see actions production.*).
 * - accounts: system account `wip` (1310, asset) if missing.
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-workshop.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate-workshop] DATABASE_URL not set — skipping");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS product_boms (
      id serial PRIMARY KEY,
      product_id integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      component_id integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity numeric(15,3) NOT NULL DEFAULT 0,
      notes text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_product_boms ON product_boms (product_id, component_id)`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS production_orders (
      id serial PRIMARY KEY,
      number text NOT NULL UNIQUE,
      product_id integer NOT NULL REFERENCES products(id),
      warehouse_id integer NOT NULL REFERENCES warehouses(id),
      branch_id integer REFERENCES branches(id),
      quantity numeric(15,3) NOT NULL DEFAULT 0,
      produced_qty numeric(15,3) NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'draft',
      material_cost numeric(15,2) NOT NULL DEFAULT 0,
      unit_cost numeric(15,2) NOT NULL DEFAULT 0,
      start_date date,
      due_date date,
      notes text,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  await pool.query(`
    INSERT INTO accounts (code, name, name_ar, type, subtype, sys_key, is_system)
    SELECT '1310', 'Work in progress (workshop)', 'أعمال تحت التصنيع (الورشة)', 'asset', 'current', 'wip', true
    WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE sys_key = 'wip')`);
  const r = await pool.query("SELECT count(*)::int AS n FROM production_orders");
  console.log(`[migrate-workshop] ready — production_orders rows: ${r.rows[0].n}`);
} catch (e) {
  console.error("[migrate-workshop] FAILED:", e.message);
  process.exit(1);
} finally {
  await pool.end();
}

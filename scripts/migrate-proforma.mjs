#!/usr/bin/env node
/**
 * Idempotent migration: creates the proforma_invoices table if missing.
 * Run automatically at service start on the hosting (see render.yaml).
 * Safe to run repeatedly — CREATE TABLE IF NOT EXISTS never alters data.
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-proforma.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] DATABASE_URL not set — skipping proforma migration");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS proforma_invoices (
      id serial PRIMARY KEY,
      number text NOT NULL UNIQUE,
      customer_id integer NOT NULL REFERENCES customers(id),
      order_id integer REFERENCES sales_orders(id),
      quote_id integer REFERENCES quotes(id),
      invoice_id integer REFERENCES invoices(id),
      project_id integer REFERENCES projects(id),
      status text NOT NULL DEFAULT 'draft',
      issue_date date NOT NULL,
      valid_until date,
      subtotal numeric(15,2) NOT NULL DEFAULT 0,
      discount_amount numeric(15,2) NOT NULL DEFAULT 0,
      tax_rate numeric(5,2) NOT NULL DEFAULT 0,
      tax_amount numeric(15,2) NOT NULL DEFAULT 0,
      total numeric(15,2) NOT NULL DEFAULT 0,
      sales_rep_id integer REFERENCES users(id),
      notes text,
      terms text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  console.log("[migrate] proforma_invoices ready");
} catch (e) {
  console.error("[migrate] proforma migration failed:", e.message);
  process.exit(1);
} finally {
  await pool.end();
}

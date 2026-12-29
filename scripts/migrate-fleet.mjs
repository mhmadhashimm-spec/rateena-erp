#!/usr/bin/env node
/**
 * Idempotent migration: vehicles fleet (Phase 9).
 * - vehicles + vehicle_logs tables.
 * - Grants fleet.* permissions to warehouse_manager / branch_manager /
 *   general_manager (full) and technician (read+create).
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-fleet.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) { console.error("[migrate-fleet] DATABASE_URL not set — skipping"); process.exit(0); }

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vehicles (
      id serial PRIMARY KEY,
      plate text NOT NULL UNIQUE,
      make text,
      model text,
      year integer,
      type text NOT NULL DEFAULT 'car',
      status text NOT NULL DEFAULT 'active',
      fuel_type text,
      driver_id integer REFERENCES users(id),
      branch_id integer REFERENCES branches(id),
      odometer numeric(15,3) NOT NULL DEFAULT 0,
      insurance_expiry date,
      registration_expiry date,
      purchase_date date,
      notes text,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vehicle_logs (
      id serial PRIMARY KEY,
      vehicle_id integer NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      log_date date NOT NULL,
      type text NOT NULL,
      odometer numeric(15,3) NOT NULL DEFAULT 0,
      amount numeric(15,2) NOT NULL DEFAULT 0,
      description text,
      driver_id integer REFERENCES users(id),
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  const grants = {
    warehouse_manager: ["fleet.read", "fleet.create", "fleet.update", "fleet.delete"],
    branch_manager: ["fleet.read", "fleet.create", "fleet.update", "fleet.delete"],
    general_manager: ["fleet.read", "fleet.create", "fleet.update", "fleet.delete"],
    technician: ["fleet.read", "fleet.create"],
  };
  for (const [role, perms] of Object.entries(grants)) {
    const r = await pool.query("SELECT permissions FROM roles WHERE key=$1", [role]);
    if (!r.rows.length) continue;
    const cur = Array.isArray(r.rows[0].permissions) ? r.rows[0].permissions : [];
    const merged = [...new Set([...cur, ...perms])];
    if (merged.length !== cur.length) {
      await pool.query("UPDATE roles SET permissions=$1 WHERE key=$2", [JSON.stringify(merged), role]);
      console.log(`[migrate-fleet] granted ${perms.join(",")} to ${role}`);
    }
  }
  const v = await pool.query("SELECT count(*)::int AS n FROM vehicles");
  console.log(`[migrate-fleet] ready — vehicles rows: ${v.rows[0].n}`);
} catch (e) {
  console.error("[migrate-fleet] FAILED:", e.message);
  process.exit(1);
} finally { await pool.end(); }

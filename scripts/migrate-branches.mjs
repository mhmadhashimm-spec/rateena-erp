#!/usr/bin/env node
/**
 * Idempotent migration: branches (Phase 1).
 * - branches table + seed (HQ / Shendi / Al-Nourab / Al-Jaili / Omdurman / Workshop)
 * - branch_id columns (users, sessions, mfa_challenges, customers, warehouses,
 *   quotes, sales_orders, invoices, proforma_invoices)
 * - users.price_increase_pct (per-seller max price increase %; admin sets it)
 * - invoices.walkin_name / walkin_phone (quick cash sale, optional for warranty)
 * - sales_lines.list_price (list-price snapshot per line)
 * - branch_manager role + one walk-in cash customer per branch (WALKIN-<id>)
 * - backfills document branch from the sales rep's branch where still NULL
 * Optional: RATEENA_BRANCH_MAP='{"warehouses":{"1":2},"users":{"3":1}}'
 *   assigns existing warehouses/users to branches (ids). Run it once the admin
 *   confirms which warehouse belongs to which branch.
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-branches.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate-branches] DATABASE_URL not set — skipping");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url });
const q = (sql, p) => pool.query(sql, p);

try {
  await q(`
    CREATE TABLE IF NOT EXISTS branches (
      id serial PRIMARY KEY,
      code text NOT NULL UNIQUE,
      name text NOT NULL,
      name_ar text NOT NULL,
      is_hq boolean NOT NULL DEFAULT false,
      is_active boolean NOT NULL DEFAULT true,
      sort_order integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS price_increase_pct numeric(5,2) NOT NULL DEFAULT 0;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE mfa_challenges ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE quotes ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS walkin_name text;
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS walkin_phone text;
    ALTER TABLE proforma_invoices ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id);
    ALTER TABLE sales_lines ADD COLUMN IF NOT EXISTS list_price numeric(15,2);
  `);

  const seeds = [
    ["HQ", "Head Office (All Branches)", "الإدارة العامة", true, 0],
    ["SHENDI", "Shendi", "شندي", false, 1],
    ["ALNOURAB", "Al-Nourab", "النوراب", false, 2],
    ["ALJAILI", "Al-Jaili", "الجيلي", false, 3],
    ["OMDURMAN", "Omdurman", "أم درمان", false, 4],
    ["WORKSHOP", "Workshop", "الورشة", false, 5],
  ];
  for (const [code, name, nameAr, isHq, sort] of seeds) {
    await q(
      `INSERT INTO branches (code, name, name_ar, is_hq, sort_order) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (code) DO NOTHING`,
      [code, name, nameAr, isHq, sort]);
  }

  const bmPerms = [
    ...["crm", "sales"].flatMap((m) => ["read", "create", "update", "delete", "approve", "export"].map((a) => `${m}.${a}`)),
    "inventory.read", "inventory.update",
    "projects.read", "projects.create", "projects.update",
    "dashboard.read", "documents.read", "documents.create", "documents.update",
    "maintenance.read", "reports.read", "approvals.read", "field.read",
  ];
  await q(
    `INSERT INTO roles (key, name, name_ar, permissions, is_system) VALUES ($1,$2,$3,$4::jsonb,true)
     ON CONFLICT (key) DO NOTHING`,
    ["branch_manager", "Branch Manager", "مدير فرع", JSON.stringify(bmPerms)]);

  // One walk-in cash customer per branch (+ HQ) for quick cash sales.
  await q(`
    INSERT INTO customers (code, name, type, status, source, branch_id)
    SELECT 'WALKIN-' || b.id, 'Cash customer — ' || b.name_ar, 'individual', 'active', 'walk_in', b.id
    FROM branches b
    WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.code = 'WALKIN-' || b.id);
    INSERT INTO customers (code, name, type, status, source, branch_id)
    SELECT 'WALKIN-HQ', 'Cash customer — الإدارة العامة', 'individual', 'active', 'walk_in', NULL
    WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.code = 'WALKIN-HQ');
  `);

  // Backfill: legacy documents take their branch from the sales rep.
  for (const t of ["quotes", "sales_orders", "invoices", "proforma_invoices"]) {
    await q(`UPDATE ${t} d SET branch_id = u.branch_id FROM users u
             WHERE d.sales_rep_id = u.id AND d.branch_id IS NULL AND u.branch_id IS NOT NULL`);
  }

  // Optional explicit mapping of existing warehouses / users to branches.
  const rawMap = process.env.RATEENA_BRANCH_MAP;
  if (rawMap) {
    try {
      const map = JSON.parse(rawMap);
      const apply = async (table, entries) => {
        for (const [rowId, branchId] of Object.entries(entries ?? {})) {
          const r = await q(`UPDATE ${table} SET branch_id=$1 WHERE id=$2`, [Number(branchId), Number(rowId)]);
          if (r.rowCount) console.log(`[migrate-branches] ${table}#${rowId} -> branch#${branchId}`);
        }
      };
      await apply("warehouses", map.warehouses);
      await apply("users", map.users);
    } catch (e) {
      console.error("[migrate-branches] RATEENA_BRANCH_MAP invalid, skipped:", e.message);
    }
  }

  const unassigned = await q("SELECT code, name FROM warehouses WHERE branch_id IS NULL ORDER BY id");
  for (const w of unassigned.rows)
    console.log(`[migrate-branches] NOTE warehouse ${w.code} (${w.name}) is not assigned to a branch yet — assign it in Inventory > Warehouses to restrict it.`);

  const counts = await q("SELECT (SELECT count(*) FROM branches) AS branches, (SELECT count(*) FROM roles WHERE key='branch_manager') AS bm_role");
  console.log(`[migrate-branches] ready — branches=${counts.rows[0].branches}, branch_manager role=${counts.rows[0].bm_role}`);
} catch (e) {
  console.error("[migrate-branches] FAILED:", e.message);
  process.exit(1);
} finally {
  await pool.end();
}

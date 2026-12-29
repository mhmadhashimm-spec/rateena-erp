#!/usr/bin/env node
/**
 * Idempotent migration: FX repricing of draft documents.
 * - purchase_lines.list_price (the product's list/cost price converted to the
 *   document currency at save time) — sales_lines already has list_price.
 *   The list price is the baseline that lets an editable (draft) document be
 *   repriced at today's exchange board rate when it is reopened, preserving
 *   each line's markup/discount ratio over the list price.
 * - Backfills missing list prices from the linked product at the CURRENT
 *   board rates, so legacy draft lines reprice correctly from now on.
 * Issued/posted documents are never touched (their stored lines are final).
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-fx-reprice.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate-fx-reprice] DATABASE_URL not set — skipping");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query("ALTER TABLE purchase_lines ADD COLUMN IF NOT EXISTS list_price numeric(15,2) NOT NULL DEFAULT 0");

  const s = await pool.query("SELECT key, value FROM settings WHERE key IN ('usd_rate_sdg','aed_rate_sdg')");
  const rates = Object.fromEntries(s.rows.map((r) => [r.key, Number(r.value) || 0]));
  const usd = rates.usd_rate_sdg || 0, aed = rates.aed_rate_sdg || 0;
  const rateExpr = (curExpr) =>
    `CASE WHEN ${curExpr}='USD' THEN $1 WHEN ${curExpr}='AED' THEN $2 ELSE 1 END`;

  const sales = await pool.query(
    `UPDATE sales_lines l SET list_price = ROUND(p.sale_price * ${rateExpr("p.price_currency")}, 2)
     FROM products p
     WHERE p.id = l.product_id AND (l.list_price IS NULL OR l.list_price = 0)
       AND p.sale_price > 0 AND ${rateExpr("p.price_currency")} > 0`,
    [usd, aed]);
  const pur = await pool.query(
    `UPDATE purchase_lines l SET list_price = ROUND(p.cost_price * ${rateExpr("p.price_currency")}, 2)
     FROM products p
     WHERE p.id = l.product_id AND (l.list_price IS NULL OR l.list_price = 0)
       AND p.cost_price > 0 AND ${rateExpr("p.price_currency")} > 0`,
    [usd, aed]);
  console.log(`[migrate-fx-reprice] ready — sales list prices backfilled: ${sales.rowCount}, purchase: ${pur.rowCount} (USD=${usd}, AED=${aed})`);
} catch (e) {
  console.error("[migrate-fx-reprice] FAILED:", e.message);
  process.exit(1);
} finally {
  await pool.end();
}

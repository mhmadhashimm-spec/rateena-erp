#!/usr/bin/env node
/**
 * Idempotent migration: FX pricing (Phase 2).
 * - products.price_currency (USD/AED/SDG) — the currency the product's
 *   sale/cost prices are entered in. Defaults to USD (current behaviour).
 * - settings.aed_rate_sdg (SDG per 1 AED) seeded to 0 if missing
 *   (usd_rate_sdg already exists). Rates are updated manually on the
 *   exchange board (Admin > Settings) and reprice NEW documents only —
 *   saved documents keep the prices stored on their lines.
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-fx.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate-fx] DATABASE_URL not set — skipping");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query("ALTER TABLE products ADD COLUMN IF NOT EXISTS price_currency text NOT NULL DEFAULT 'USD'");
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ('aed_rate_sdg', '0'::jsonb)
     ON CONFLICT (key) DO NOTHING`);
  const r = await pool.query("SELECT count(*)::int AS n FROM products WHERE price_currency IS NULL OR price_currency = ''");
  console.log(`[migrate-fx] ready — products.price_currency present, empty rows: ${r.rows[0].n}`);
} catch (e) {
  console.error("[migrate-fx] FAILED:", e.message);
  process.exit(1);
} finally {
  await pool.end();
}

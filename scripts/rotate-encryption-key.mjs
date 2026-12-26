#!/usr/bin/env node
/**
 * Re-encrypts all AES-256-GCM fields under a new primary key.
 * Usage:
 *   DATABASE_URL=postgresql://... APP_ENCRYPTION_KEYS="new-key,old-key" \
 *     node scripts/rotate-encryption-key.mjs [--dry-run]
 * The application reads APP_ENCRYPTION_KEYS as a ring (encrypt with the first
 * key, decrypt tries all), so: deploy ring="new,old" -> run this script ->
 * verify -> redeploy with only "new". No ciphertext is ever undecryptable
 * during the procedure because the old key stays in the ring until the end.
 */
import pg from "pg";
import crypto from "node:crypto";

const dryRun = process.argv.includes("--dry-run");
const ring = (process.env.APP_ENCRYPTION_KEYS || process.env.APP_ENCRYPTION_KEY || "")
  .split(",").map((s) => s.trim()).filter(Boolean);
if (ring.length < 1) { console.error("Set APP_ENCRYPTION_KEYS (first key = new primary)"); process.exit(1); }
const keys = ring.map((k) => crypto.createHash("sha256").update(k).digest());
const [newKey, ...oldKeys] = keys;

function decryptWith(val, key) {
  const [, , iv, tag, ct] = val.split(":");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
function decryptAny(val) {
  for (const k of keys) { try { return decryptWith(val, k); } catch {} }
  return null;
}
function encryptNew(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", newKey, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `enc:v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${ct.toString("base64")}`;
}
function isUnderNewKey(val) {
  try { decryptWith(val, newKey); return true; } catch { return false; }
}

// Encrypted-at-rest columns (see src/lib/resources.ts enc fields + integrations).
const TARGETS = [
  ["integrations", "config"],
  ["employees", "national_id"],
  ["employees", "bank_account"],
  ["users", "mfa_secret_enc"],
  ["users", "mfa_pending_secret_enc"],
];

const client = new pg.Client(process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5433/app_db");
await client.connect();
let totalUpdated = 0, totalSkipped = 0, failures = 0;
for (const [table, col] of TARGETS) {
  let rows;
  try {
    rows = (await client.query(`SELECT id, "${col}" AS v FROM "${table}" WHERE "${col}" LIKE 'enc:v1:%'`)).rows;
  } catch (e) {
    console.log(`skip ${table}.${col} (${e.message.split("\n")[0]})`);
    continue;
  }
  let updated = 0, skipped = 0;
  for (const r of rows) {
    if (isUnderNewKey(r.v)) { skipped++; continue; }
    const plain = decryptAny(r.v);
    if (plain == null) { failures++; console.error(`FAIL ${table}#${r.id}.${col}: no ring key decrypts this value`); continue; }
    if (!dryRun) await client.query(`UPDATE "${table}" SET "${col}"=$1 WHERE id=$2`, [encryptNew(plain), r.id]);
    updated++;
  }
  console.log(`${table}.${col}: ${rows.length} encrypted, ${updated} ${dryRun ? "would rotate" : "rotated"}, ${skipped} already under new key`);
  totalUpdated += updated; totalSkipped += skipped;
}
console.log(`DONE total ${dryRun ? "would rotate" : "rotated"}=${totalUpdated} skipped=${totalSkipped} failures=${failures}`);
await client.end();
process.exit(failures ? 2 : 0);

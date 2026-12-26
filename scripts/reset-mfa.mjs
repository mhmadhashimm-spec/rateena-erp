#!/usr/bin/env node
/**
 * Break-glass recovery: disable MFA for one account (operator with shell+DB
 * access only). Usage: DATABASE_URL=... node scripts/reset-mfa.mjs user@email.com
 * The account will be asked to re-enroll at its next sign-in.
 */
import pg from "pg";
const email = (process.argv[2] || "").toLowerCase();
if (!email) { console.error("Usage: node scripts/reset-mfa.mjs user@email.com"); process.exit(1); }
const client = new pg.Client(process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5433/app_db");
await client.connect();
const r = await client.query(
  "UPDATE users SET mfa_enabled=false, mfa_secret_enc=NULL, mfa_pending_secret_enc=NULL, mfa_backup_hashes='[]'::jsonb WHERE email=$1 RETURNING id, email, role_key",
  [email]);
if (!r.rows.length) { console.error("No user with that email"); process.exit(1); }
console.log("MFA reset for:", r.rows[0]);
await client.end();

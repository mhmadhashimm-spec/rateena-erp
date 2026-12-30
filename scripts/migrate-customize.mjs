#!/usr/bin/env node
/**
 * Idempotent migration: self-customization (custom fields + custom reports).
 * - custom_field_defs: admin-defined extra fields per record type
 * - custom_field_values: EAV values (one row per field/record)
 * - custom_reports: report-builder configurations built from the UI
 * Usage: DATABASE_URL=postgresql://... node scripts/migrate-customize.mjs
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate-customize] DATABASE_URL not set — skipping");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url });
try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS custom_field_defs (
      id serial PRIMARY KEY,
      entity text NOT NULL,
      label_en text NOT NULL DEFAULT '',
      label_ar text NOT NULL DEFAULT '',
      type text NOT NULL DEFAULT 'text',
      options jsonb NOT NULL DEFAULT '[]'::jsonb,
      required boolean NOT NULL DEFAULT false,
      show_in_list boolean NOT NULL DEFAULT false,
      is_active boolean NOT NULL DEFAULT true,
      sort integer NOT NULL DEFAULT 0,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS custom_field_values (
      id serial PRIMARY KEY,
      field_id integer NOT NULL REFERENCES custom_field_defs(id) ON DELETE CASCADE,
      entity text NOT NULL,
      entity_id integer NOT NULL,
      value_text text,
      value_number numeric(18,4),
      value_date date,
      CONSTRAINT uq_cfv_entity_field UNIQUE (entity, entity_id, field_id)
    );
    CREATE INDEX IF NOT EXISTS ix_cfv_entity ON custom_field_values(entity, entity_id);
    CREATE TABLE IF NOT EXISTS custom_reports (
      id serial PRIMARY KEY,
      name_en text NOT NULL DEFAULT '',
      name_ar text NOT NULL DEFAULT '',
      entity text NOT NULL,
      config jsonb NOT NULL DEFAULT '{"columns":[]}'::jsonb,
      shared boolean NOT NULL DEFAULT true,
      is_active boolean NOT NULL DEFAULT true,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz
    );
  `);
  console.log("[migrate-customize] custom_field_defs/custom_field_values/custom_reports ready");
} finally {
  await pool.end();
}

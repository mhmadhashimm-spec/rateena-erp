import { pool } from "@/db";
import type { PoolClient } from "pg";

export type Db = { query: (text: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }> };

export const toCamel = (s: string) => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
export const toSnake = (s: string) => s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());

function camelRow(r: Record<string, unknown>) {
  const o: Record<string, unknown> = {};
  for (const k of Object.keys(r)) o[toCamel(k)] = r[k];
  return o;
}

export async function q<T = any>(text: string, params: unknown[] = [], c: Db = pool as unknown as Db): Promise<T[]> {
  const res = await c.query(text, params);
  return res.rows.map(camelRow) as T[];
}

export async function q1<T = any>(text: string, params: unknown[] = [], c: Db = pool as unknown as Db): Promise<T | null> {
  const rows = await q<T>(text, params, c);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export const today = () => new Date().toISOString().slice(0, 10);
export const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
  return Number.isFinite(n) ? n : 0;
};
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

import { cache } from "react";
import { cookies, headers } from "next/headers";
import { q, q1, type Db } from "@/lib/sql";
import { pool } from "@/db";
import { randomToken, sha256 } from "@/lib/security";
import { hasPerm } from "@/lib/rbac";
import { isProductionMode } from "@/lib/production";

export const COOKIE = "sid";
const SESSION_HOURS = 12;

export interface SessionUser {
  id: number; name: string; email: string; roleKey: string; roleName: string; roleNameAr: string;
  perms: string[]; preferences: Record<string, any>; mfaEnabled: boolean;
  branchId: number | null; sessionBranchId: number | null;
  branchName: string | null; branchNameAr: string | null;
  priceIncreasePct: number;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = "error") { super(message); }
}

export function can(user: { perms: string[] }, perm: string) { return hasPerm(user.perms, perm); }

/**
 * Session token sources, in priority order:
 * 1) httpOnly cookie (normal flow)
 * 2) `x-sidt` header injected by proxy.ts from a `?sidt=` landing URL
 *    (fallback for browsers that drop cookies inside embedded preview iframes)
 * 3) `Authorization: Bearer <token>` (sent by the client API helper from localStorage)
 */
export async function requestToken(): Promise<string | undefined> {
  const jar = await cookies();
  const fromCookie = jar.get(COOKIE)?.value;
  if (fromCookie) return fromCookie;
  // Production mode: httpOnly cookie only — sidt/Bearer fallbacks disabled.
  if (isProductionMode()) return undefined;
  const h = await headers();
  const fromHeader = h.get("x-sidt");
  if (fromHeader) return fromHeader;
  const auth = h.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim() || undefined;
  return undefined;
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = await requestToken();
  if (!token) return null;
  const row = await q1(
    `SELECT u.id, u.name, u.email, u.role_key, u.is_active, u.grants, u.denies, u.preferences, u.mfa_enabled, s.id AS session_id, s.expires_at,
            u.branch_id, u.price_increase_pct, s.branch_id AS session_branch_id,
            b.name AS branch_name, b.name_ar AS branch_name_ar,
            r.permissions, r.name AS role_name, r.name_ar AS role_name_ar
       FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN roles r ON r.key = u.role_key
       LEFT JOIN branches b ON b.id = COALESCE(s.branch_id, u.branch_id)
      WHERE s.token_hash = $1`, [sha256(token)]);
  if (!row || !row.isActive || new Date(row.expiresAt) < new Date()) return null;
  const base: string[] = row.permissions ?? [];
  const denies: string[] = row.denies ?? [];
  const perms = base.includes("*") ? ["*"] : Array.from(new Set([...base, ...(row.grants ?? [])])).filter((p) => !denies.includes(p));
  // sliding session
  if (new Date(row.expiresAt).getTime() - Date.now() < (SESSION_HOURS / 2) * 3600e3) {
    pool.query("UPDATE sessions SET expires_at = now() + interval '12 hours' WHERE id = $1", [row.sessionId]).catch(() => {});
  }
  return { id: row.id, name: row.name, email: row.email, roleKey: row.roleKey, roleName: row.roleName ?? row.roleKey,
    roleNameAr: row.roleNameAr ?? row.roleKey, perms, preferences: row.preferences ?? {}, mfaEnabled: !!row.mfaEnabled,
    branchId: row.branchId ?? null, sessionBranchId: row.sessionBranchId ?? null,
    branchName: row.branchName ?? null, branchNameAr: row.branchNameAr ?? null,
    priceIncreasePct: Number(row.priceIncreasePct ?? 0) || 0 };
});

export async function createSession(userId: number, ip: string, ua: string, branchId?: number | null) {
  const token = randomToken();
  await pool.query(
    "INSERT INTO sessions (user_id, branch_id, token_hash, expires_at, ip, user_agent) VALUES ($1,$2,$3, now() + interval '12 hours', $4, $5)",
    [userId, branchId ?? null, sha256(token), ip, ua.slice(0, 250)]);
  await pool.query("DELETE FROM sessions WHERE expires_at < now()");
  // Bound accumulated sessions per user (keep the 10 newest) to limit token sprawl.
  await pool.query("DELETE FROM sessions WHERE user_id=$1 AND id NOT IN (SELECT id FROM sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10)", [userId]);
  const secure = await isHttps();
  const prod = isProductionMode();
  // Demo/preview embeds need SameSite=None (+Secure, Partitioned); CSRF is enforced via Sec-Fetch-Site in api.ts.
  // Production uses SameSite=Lax with the httpOnly cookie only (see lib/production.ts).
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: prod ? "lax" : secure ? "none" : "lax", secure, partitioned: !prod && secure, path: "/", maxAge: SESSION_HOURS * 3600 });
  return token;
}

export async function destroySession() {
  const jar = await cookies();
  const token = await requestToken();
  if (token) await pool.query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  const secure = await isHttps();
  jar.set(COOKIE, "", { httpOnly: true, sameSite: isProductionMode() ? "lax" : secure ? "none" : "lax", secure, partitioned: !isProductionMode() && secure, path: "/", maxAge: 0 });
}

async function isHttps() {
  const h = await headers();
  const proto = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  if (proto === "https") return true;
  if (/proto=https/i.test(h.get("forwarded") ?? "")) return true;
  // Behind the Arena/e2b preview proxy TLS is terminated at the proxy; the
  // public host is always https even if x-forwarded-proto is not propagated.
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  if (host.includes(".e2b.app")) return true;
  return false;
}

export async function audit(
  user: { id: number; name: string } | null, action: string, entity: string, entityId: string | number | null,
  summary?: string, changes?: unknown, c: Db = pool as unknown as Db, ip?: string,
) {
  await c.query(
    "INSERT INTO audit_logs (user_id, user_name, action, entity, entity_id, summary, changes, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    [user?.id ?? null, user?.name ?? "system", action, entity, entityId == null ? null : String(entityId), summary ?? null,
      changes === undefined ? null : JSON.stringify(changes), ip ?? null]);
}

export async function getSetting<T = any>(key: string, fallback: T): Promise<T> {
  const r = await q1("SELECT value FROM settings WHERE key = $1", [key]);
  return r ? (r.value as T) : fallback;
}
export async function getSettings(): Promise<Record<string, any>> {
  const rows = await q("SELECT key, value FROM settings");
  return Object.fromEntries(rows.map((r: any) => [r.key, r.value]));
}

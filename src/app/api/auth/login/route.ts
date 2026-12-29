import { route } from "@/lib/api";
import { ApiError, createSession } from "@/lib/auth";
import { q1 } from "@/lib/sql";
import { pool } from "@/db";
import { verifyPassword, rateLimit, randomToken, sha256 } from "@/lib/security";
import { isProductionMode } from "@/lib/production";
import { resolveLoginBranch } from "@/lib/branch";

export const dynamic = "force-dynamic";

export const POST = route(async ({ body, ip, req }) => {
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const ua = req.headers.get("user-agent") ?? "";
  const log = (userId: number | null, success: boolean, reason: string) =>
    pool.query("INSERT INTO login_logs (email, user_id, success, reason, ip, user_agent) VALUES ($1,$2,$3,$4,$5,$6)", [email, userId, success, reason, ip, ua.slice(0, 250)]);
  if (!rateLimit(`login:${ip}`, 20, 10 * 60_000)) throw new ApiError(429, "Too many attempts. Try again later.", "rate_limited");
  if (email && !rateLimit(`login:email:${ip}:${email}`, 15, 10 * 60_000)) throw new ApiError(429, "Too many attempts. Try again later.", "rate_limited");
  const u = await q1("SELECT * FROM users WHERE email=$1", [email]);
  if (!u) { await log(null, false, "unknown_user"); throw new ApiError(401, "Invalid email or password", "invalid_credentials"); }
  if (!u.isActive) { await log(u.id, false, "disabled"); throw new ApiError(403, "Account is disabled", "disabled"); }
  if (u.lockedUntil && new Date(u.lockedUntil) > new Date()) { await log(u.id, false, "locked"); throw new ApiError(423, "Account temporarily locked. Try again later.", "locked"); }
  if (!verifyPassword(password, u.passwordHash)) {
    const n = (u.failedAttempts ?? 0) + 1;
    await pool.query("UPDATE users SET failed_attempts=$1, locked_until = CASE WHEN $1 >= 5 THEN now() + interval '15 minutes' ELSE NULL END WHERE id=$2", [n, u.id]);
    await log(u.id, false, "bad_password");
    throw new ApiError(401, "Invalid email or password", "invalid_credentials");
  }
  await pool.query("UPDATE users SET failed_attempts=0, locked_until=NULL, last_login_at=now() WHERE id=$1", [u.id]);
  // Branch chosen before sign-in (validated server-side; branch-bound accounts
  // cannot sign in to a different branch). Falls back to the user's home branch.
  const branchId = await resolveLoginBranch(pool as any, u, body?.branchId);
  if (u.mfaEnabled) {
    // Password accepted: require the second factor before issuing a session.
    const mfaToken = randomToken();
    await pool.query("DELETE FROM mfa_challenges WHERE user_id=$1", [u.id]);
    await pool.query("INSERT INTO mfa_challenges (token_hash, user_id, branch_id, expires_at) VALUES ($1,$2,$3, now() + interval '5 minutes')", [sha256(mfaToken), u.id, branchId]);
    await log(u.id, true, "mfa_challenge");
    return { ok: true, mfaRequired: true, mfaToken };
  }
  const token = await createSession(u.id, ip, ua, branchId);
  await log(u.id, true, "ok");
  // Debug aid: shows how the preview proxy forwards scheme/host (helps diagnose cookie issues)
  console.log(JSON.stringify({ at: "login", proto: req.headers.get("x-forwarded-proto"), fhost: req.headers.get("x-forwarded-host"), host: req.headers.get("host"), fetchSite: req.headers.get("sec-fetch-site") }));
  // Token is also returned so the client can store it (localStorage) and land on
  // /dashboard?sidt=... — a fallback for browsers that drop cookies in iframes.
  return isProductionMode() ? { ok: true } : { ok: true, token };
}, { anon: true });

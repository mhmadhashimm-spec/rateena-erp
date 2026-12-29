import { NextRequest, NextResponse } from "next/server";
import { q1 } from "@/lib/sql";
import { pool } from "@/db";
import { verifyPassword, rateLimit, randomToken, sha256 } from "@/lib/security";
import { COOKIE } from "@/lib/auth";
import { resolveLoginBranch } from "@/lib/branch";

export const dynamic = "force-dynamic";

/**
 * Native (no-JS) fallback for the login form.
 * The React form POSTs to /api/auth/login when JavaScript is hydrated;
 * if hydration fails (e.g. dev HMR websocket blocked in embedded previews),
 * the browser submits this form normally and we log in via redirect.
 */
function publicBase(req: NextRequest): URL {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let proto = (req.headers.get("x-forwarded-proto") ?? "http").split(",")[0].trim().toLowerCase();
  // The e2b preview proxy always serves https externally, even when it
  // forwards the request to this server over plain http.
  if (host?.includes(".e2b.app")) proto = "https";
  if (/proto=https/i.test(req.headers.get("forwarded") ?? "")) proto = "https";
  if (host) return new URL(`${proto}://${host}`);
  return new URL(req.url);
}

export async function POST(req: NextRequest) {
  const base = publicBase(req);
  const fail = (code: string) => NextResponse.redirect(new URL(`/login?error=${code}`, base), 303);

  // CSRF: native same-origin form posts arrive as same-origin / same-site / none.
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return fail("invalid_credentials");

  let email = "";
  let password = "";
  let branchRaw: string | null = null;
  try {
    const fd = await req.formData();
    email = String(fd.get("email") ?? "").trim().toLowerCase();
    password = String(fd.get("password") ?? "");
    branchRaw = fd.get("branchId") ? String(fd.get("branchId")) : null;
  } catch {
    return fail("invalid_credentials");
  }

  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 250);
  const log = (userId: number | null, success: boolean, reason: string) =>
    pool.query(
      "INSERT INTO login_logs (email, user_id, success, reason, ip, user_agent) VALUES ($1,$2,$3,$4,$5,$6)",
      [email, userId, success, reason, ip, ua],
    );

  if (!rateLimit(`login:${ip}`, 20, 10 * 60_000)) {
    await log(null, false, "rate_limited");
    return fail("rate_limited");
  }
  if (email && !rateLimit(`login:email:${ip}:${email}`, 15, 10 * 60_000)) {
    await log(null, false, "rate_limited");
    return fail("rate_limited");
  }
  if (!email || !password) return fail("invalid_credentials");

  const u = await q1("SELECT * FROM users WHERE email=$1", [email]);
  if (!u) { await log(null, false, "unknown_user"); return fail("invalid_credentials"); }
  if (!u.isActive) { await log(u.id, false, "disabled"); return fail("disabled"); }
  if (u.lockedUntil && new Date(u.lockedUntil) > new Date()) { await log(u.id, false, "locked"); return fail("locked"); }
  if (!verifyPassword(password, u.passwordHash)) {
    const n = (u.failedAttempts ?? 0) + 1;
    await pool.query(
      "UPDATE users SET failed_attempts=$1, locked_until = CASE WHEN $1 >= 5 THEN now() + interval '15 minutes' ELSE NULL END WHERE id=$2",
      [n, u.id],
    );
    await log(u.id, false, "bad_password");
    return fail("invalid_credentials");
  }

  await pool.query("UPDATE users SET failed_attempts=0, locked_until=NULL, last_login_at=now() WHERE id=$1", [u.id]);
  // MFA accounts must complete the second factor via the JS login flow.
  if (u.mfaEnabled) { await log(u.id, true, "mfa_challenge"); return fail("mfa_required"); }
  // Branch chosen on the sign-in screen (validated server-side).
  let branchId: number | null = null;
  try {
    branchId = await resolveLoginBranch(pool as any, u, branchRaw);
  } catch {
    await log(u.id, false, "branch_mismatch");
    return fail("branch_mismatch");
  }
  const token = randomToken();
  await pool.query(
    "INSERT INTO sessions (user_id, branch_id, token_hash, expires_at, ip, user_agent) VALUES ($1,$2,$3, now() + interval '12 hours', $4, $5)",
    [u.id, branchId, sha256(token), ip, ua],
  );
  await pool.query("DELETE FROM sessions WHERE expires_at < now()");
  await log(u.id, true, "ok");

  const res = NextResponse.redirect(new URL(`/dashboard?sidt=${encodeURIComponent(token)}`, base), 303);
  const secure = base.protocol === "https:";
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: secure ? "none" : "lax",
    secure,
    partitioned: secure,
    path: "/",
    maxAge: 12 * 3600,
  });
  return res;
}

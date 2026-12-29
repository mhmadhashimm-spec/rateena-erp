import { route, ApiError } from "@/lib/api";
import { audit, createSession } from "@/lib/auth";
import { q1 } from "@/lib/sql";
import { pool } from "@/db";
import { decrypt, randomToken, rateLimit, sha256 } from "@/lib/security";
import { verifyTotp, hashBackupCode } from "@/lib/mfa";
import { isProductionMode } from "@/lib/production";

export const dynamic = "force-dynamic";

/** Second-factor verification: TOTP code or a one-time backup recovery code. */
export const POST = route(async ({ body, ip, req }) => {
  if (!rateLimit(`mfa-verify:${ip}`, 20, 60_000)) throw new ApiError(429, "Too many attempts. Please slow down.", "rate_limited");
  const generic = () => new ApiError(401, "Invalid or expired verification code", "mfa_invalid");
  const mfaToken = String(body?.mfaToken ?? "");
  const code = String(body?.code ?? "");
  if (!mfaToken || !code) throw generic();
  const ch = await q1("SELECT * FROM mfa_challenges WHERE token_hash=$1", [sha256(mfaToken)]);
  if (!ch) throw generic();
  if (new Date(ch.expiresAt) < new Date()) {
    await pool.query("DELETE FROM mfa_challenges WHERE id=$1", [ch.id]);
    throw generic();
  }
  const user = await q1("SELECT * FROM users WHERE id=$1", [ch.userId]);
  if (!user || !user.isActive || !user.mfaEnabled) throw generic();

  let ok = false;
  let usedBackup = false;
  const secret = user.mfaSecretEnc ? decrypt(user.mfaSecretEnc) : null;
  if (secret && verifyTotp(secret, code)) ok = true;
  if (!ok) {
    const hashes: string[] = Array.isArray(user.mfaBackupHashes) ? user.mfaBackupHashes : [];
    const h = hashBackupCode(code);
    const idx = hashes.indexOf(h);
    if (idx >= 0) {
      const rest = hashes.filter((_, i) => i !== idx);
      await pool.query("UPDATE users SET mfa_backup_hashes=$1 WHERE id=$2", [JSON.stringify(rest), user.id]);
      ok = true;
      usedBackup = true;
    }
  }
  if (!ok) {
    const attempts = (ch.attempts ?? 0) + 1;
    if (attempts >= 5) await pool.query("DELETE FROM mfa_challenges WHERE id=$1", [ch.id]);
    else await pool.query("UPDATE mfa_challenges SET attempts=$1 WHERE id=$2", [attempts, ch.id]);
    await audit(user, "mfa.failed", "user", user.id, usedBackup ? "Backup code failed" : "Verification code failed", undefined, undefined, ip).catch(() => {});
    throw generic();
  }

  await pool.query("DELETE FROM mfa_challenges WHERE id=$1", [ch.id]);
  const ua = req.headers.get("user-agent") ?? "";
  const token = await createSession(user.id, ip, ua, ch.branchId ?? user.branchId ?? null);
  await pool.query("INSERT INTO login_logs (email, user_id, success, reason, ip, user_agent) VALUES ($1,$2,true,$3,$4,$5)",
    [user.email, user.id, usedBackup ? "mfa_backup_ok" : "mfa_ok", ip, ua.slice(0, 250)]);
  await audit(user, "mfa.verify", "user", user.id, usedBackup ? "Signed in with a backup recovery code" : "Two-factor verification succeeded", undefined, undefined, ip);
  return isProductionMode() ? { ok: true } : { ok: true, token };
}, { anon: true });

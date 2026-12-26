import { route, ApiError } from "@/lib/api";
import { audit } from "@/lib/auth";
import { q1 } from "@/lib/sql";
import { pool } from "@/db";
import { decrypt, encrypt } from "@/lib/security";
import { buildOtpauthUrl, generateBackupCodes, generateSecret, hashBackupCode, verifyTotp } from "@/lib/mfa";
import { bad } from "@/lib/posting";

export const dynamic = "force-dynamic";

const MFA_ROLES = ["super_admin", "owner"];

/**
 * MFA enrollment for Super Admin / Owner accounts.
 * init: generate a pending secret (shown once to enroll in an authenticator app);
 * verify: confirm a code, activate MFA, and return one-time backup codes;
 * disable: requires a valid current code (TOTP or backup code).
 */
export const POST = route(async ({ body, user, ip }) => {
  if (!MFA_ROLES.includes(user.roleKey)) throw new ApiError(403, "Two-factor authentication applies to Super Admin and Owner accounts", "forbidden");
  const action = String(body?.action ?? "");
  const u = await q1("SELECT * FROM users WHERE id=$1", [user.id]);
  if (!u) throw new ApiError(401, "Authentication required", "unauthenticated");

  if (action === "init") {
    const secret = generateSecret();
    await pool.query("UPDATE users SET mfa_pending_secret_enc=$1 WHERE id=$2", [encrypt(secret), user.id]);
    return { secret, otpauthUrl: buildOtpauthUrl(user.email, secret) };
  }

  if (action === "verify") {
    const pending = u.mfaPendingSecretEnc ? decrypt(u.mfaPendingSecretEnc) : null;
    if (!pending) throw bad("Start two-factor setup first");
    if (!verifyTotp(pending, String(body.code ?? ""))) throw bad("Invalid verification code. Check your authenticator app and try again.");
    const codes = generateBackupCodes(8);
    await pool.query(
      "UPDATE users SET mfa_secret_enc=$1, mfa_pending_secret_enc=NULL, mfa_enabled=true, mfa_backup_hashes=$2 WHERE id=$3",
      [u.mfaPendingSecretEnc, JSON.stringify(codes.map(hashBackupCode)), user.id]);
    await audit(user, "mfa.enroll", "user", user.id, "Two-factor authentication enabled", undefined, undefined, ip);
    return { backupCodes: codes };
  }

  if (action === "disable") {
    if (!u.mfaEnabled) throw bad("Two-factor authentication is not enabled");
    const code = String(body.code ?? "");
    let ok = false;
    const secret = u.mfaSecretEnc ? decrypt(u.mfaSecretEnc) : null;
    if (secret && verifyTotp(secret, code)) ok = true;
    if (!ok) {
      const hashes: string[] = Array.isArray(u.mfaBackupHashes) ? u.mfaBackupHashes : [];
      if (hashes.includes(hashBackupCode(code))) ok = true;
    }
    if (!ok) throw bad("Invalid verification code");
    await pool.query("UPDATE users SET mfa_enabled=false, mfa_secret_enc=NULL, mfa_pending_secret_enc=NULL, mfa_backup_hashes='[]'::jsonb WHERE id=$1", [user.id]);
    await audit(user, "mfa.disable", "user", user.id, "Two-factor authentication disabled by the account holder", undefined, undefined, ip);
    return { ok: true };
  }

  throw new ApiError(400, "Unknown action", "bad_action");
});

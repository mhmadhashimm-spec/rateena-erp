import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  const orig = Buffer.from(hash, "hex");
  return orig.length === test.length && crypto.timingSafeEqual(orig, test);
}

export const randomToken = () => crypto.randomBytes(32).toString("hex");
export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export const STORAGE_DIR = path.join(process.cwd(), "storage");

/**
 * Encryption key ring for rotation: APP_ENCRYPTION_KEYS="current,previous1,..."
 * (comma separated) — encryption always uses the FIRST key, decryption tries
 * every key in the ring. APP_ENCRYPTION_KEY alone remains supported.
 * Rotation procedure: deploy with "new,old", run scripts/rotate-encryption-key.mjs
 * to re-encrypt stored values under the new key, then drop the old key.
 */
function keyring(): Buffer[] {
  const raw = process.env.APP_ENCRYPTION_KEYS || process.env.APP_ENCRYPTION_KEY || "";
  const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length) return parts.map((k) => crypto.createHash("sha256").update(k).digest());
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  const f = path.join(STORAGE_DIR, ".enc_key");
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  return [Buffer.from(fs.readFileSync(f, "utf8").trim(), "hex")];
}
function getKey(): Buffer { return keyring()[0]; }

/** AES-256-GCM encryption for sensitive fields (national ids, bank accounts, integration tokens) */
export function encrypt(plain: string | null | undefined): string | null {
  if (plain == null || plain === "") return null;
  if (plain.startsWith("enc:v1:")) return plain;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", getKey(), iv); // first ring key = current
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `enc:v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${ct.toString("base64")}`;
}

export function decrypt(val: string | null | undefined): string | null {
  if (!val) return null;
  if (!val.startsWith("enc:v1:")) return val;
  const [, , iv, tag, ct] = val.split(":");
  for (const key of keyring()) {
    try {
      const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
      d.setAuthTag(Buffer.from(tag, "base64"));
      return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
    } catch { /* wrong ring key — try next */ }
  }
  return null;
}

const hits = new Map<string, { n: number; t: number }>();
/** simple in-memory rate limiter (per key, window ms) */
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || now - h.t > windowMs) {
    hits.set(key, { n: 1, t: now });
    return true;
  }
  h.n++;
  return h.n <= max;
}

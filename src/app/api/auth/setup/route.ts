import { route } from "@/lib/api";
import { ApiError, createSession } from "@/lib/auth";
import { q1, tx } from "@/lib/sql";
import { hashPassword } from "@/lib/security";
import { isProductionMode } from "@/lib/production";
import { seedReference } from "@/lib/seed";
import { bad } from "@/lib/posting";

export const dynamic = "force-dynamic";

export const POST = route(async ({ body, ip, req }) => {
  const exists = await q1("SELECT COUNT(*)::int AS n FROM users");
  if (exists.n > 0) throw new ApiError(403, "System is already initialized", "initialized");
  const name = String(body?.name ?? "").trim(), email = String(body?.email ?? "").trim().toLowerCase(), password = String(body?.password ?? "");
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Valid name and email are required");
  if (password.length < 8) throw bad("Password must be at least 8 characters");
  const id = await tx(async (c) => {
    await seedReference(c);
    const u = await q1("INSERT INTO users (email, name, password_hash, role_key) VALUES ($1,$2,$3,'super_admin') RETURNING id", [email, name, hashPassword(password)], c);
    const set = async (k: string, v: unknown) => c.query("INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [k, JSON.stringify(v)]);
    if (body?.company) await set("company_name", String(body.company));
    if (body?.currency) await set("currency", String(body.currency).toUpperCase().slice(0, 5));
    if (body?.taxRate != null) await set("tax_rate", Number(body.taxRate) || 0);
    return u.id;
  });
  const token = await createSession(id, ip, req.headers.get("user-agent") ?? "");
  return isProductionMode() ? { ok: true } : { ok: true, token };
}, { anon: true });

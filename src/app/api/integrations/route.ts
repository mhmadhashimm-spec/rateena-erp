import { route } from "@/lib/api";
import { q } from "@/lib/sql";
import { decrypt } from "@/lib/security";

export const dynamic = "force-dynamic";
export const GET = route(async () => {
  const rows = await q("SELECT id, channel, name, enabled, config FROM integrations ORDER BY id");
  return { rows: rows.map((r: any) => { const cfg = r.config ? JSON.parse(decrypt(r.config) ?? "{}") : {}; return { id: r.id, channel: r.channel, name: r.name, enabled: r.enabled, config: Object.fromEntries(Object.entries(cfg).map(([k, v]) => [k, /token|secret|key|password/i.test(k) ? "••••••••" : v])) }; }) };
}, { perm: "admin.read" });

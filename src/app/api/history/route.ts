import { route, ApiError } from "@/lib/api";
import { q } from "@/lib/sql";
import { can } from "@/lib/auth";
import { RES, resPerm } from "@/lib/resources";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const r = RES[sp.get("entity") ?? ""];
  if (!r || !can(user, resPerm(r, "read"))) throw new ApiError(403, "Forbidden", "forbidden");
  const rows = await q("SELECT id, user_name, action, summary, changes, created_at FROM audit_logs WHERE entity=$1 AND entity_id=$2 ORDER BY id DESC LIMIT 50", [r.key, sp.get("id")]);
  return { rows };
});

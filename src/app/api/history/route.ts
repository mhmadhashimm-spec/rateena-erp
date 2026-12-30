import { route, ApiError } from "@/lib/api";
import { q } from "@/lib/sql";
import { can } from "@/lib/auth";
import { RES, resPerm } from "@/lib/resources";
import { q1 } from "@/lib/sql";
import { assertCanSeeBranch, type BranchUser } from "@/lib/branch";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const r = RES[sp.get("entity") ?? ""];
  if (!r || !can(user, resPerm(r, "read"))) throw new ApiError(403, "Forbidden", "forbidden");
  if (r.branch) { const rowB = await q1(`SELECT branch_id FROM ${r.table} WHERE id=$1`, [sp.get("id")]); if (rowB) assertCanSeeBranch(user as BranchUser, rowB.branchId, r.branch); }
  const rows = await q("SELECT id, user_name, action, summary, changes, created_at FROM audit_logs WHERE entity=$1 AND entity_id=$2 ORDER BY id DESC LIMIT 50", [r.key, sp.get("id")]);
  return { rows };
});

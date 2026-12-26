import { route } from "@/lib/api";
import { q } from "@/lib/sql";
import { pendingForUser } from "@/lib/workflow";

export const dynamic = "force-dynamic";
export const GET = route(async ({ user }) => {
  const mine = await pendingForUser(user);
  const names = await q("SELECT id, name FROM users");
  const nm = Object.fromEntries(names.map((u: any) => [u.id, u.name]));
  const decorate = (r: any) => ({ ...r, requesterName: nm[r.requestedBy] ?? "—" });
  const requested = await q("SELECT * FROM approval_requests WHERE requested_by=$1 ORDER BY created_at DESC LIMIT 30", [user.id]);
  const history = await q("SELECT * FROM approval_requests WHERE status<>'pending' ORDER BY decided_at DESC NULLS LAST LIMIT 30");
  return { mine: mine.map(decorate), requested: requested.map(decorate), history: history.map(decorate) };
}, { perm: "approvals.read" });

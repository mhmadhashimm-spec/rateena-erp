import { route } from "@/lib/api";
import { q, q1 } from "@/lib/sql";
import { runAutomation } from "@/lib/automation";

export const dynamic = "force-dynamic";

export const GET = route(async ({ user, req }) => {
  if (req.nextUrl.searchParams.get("run")) await runAutomation(false).catch(() => {});
  const rows = await q("SELECT id, type, severity, title, title_ar, body, body_ar, link, is_read, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2", [user.id, parseInt(req.nextUrl.searchParams.get("limit") ?? "30", 10) || 30]);
  const n = await q1("SELECT COUNT(*)::int AS n FROM notifications WHERE user_id=$1 AND NOT is_read", [user.id]);
  return { rows, unread: n.n };
});

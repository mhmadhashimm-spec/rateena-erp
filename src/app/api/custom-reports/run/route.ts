import { route, bad } from "@/lib/api";
import { q1 } from "@/lib/sql";
import { can, ApiError } from "@/lib/auth";
import { runCustomReport } from "@/lib/customize-server";
import { RES } from "@/lib/resources";

export const dynamic = "force-dynamic";

/** POST {id} → run saved report; POST {entity,config} → builder preview (admin.update). */
export const POST = route(async ({ body, user }) => {
  if (body?.id) {
    const rep = await q1(`SELECT * FROM custom_reports WHERE id=$1 AND is_active`, [Number(body.id)]);
    if (!rep) throw bad("Report not found");
    if (!rep.shared && rep.created_by !== user.id && !can(user, "admin.read")) throw new ApiError(403, "Forbidden", "forbidden");
    const mod = RES[rep.entity]?.module;
    if (mod && mod !== "ops" && !can(user, `${mod}.read`)) throw new ApiError(403, `You do not have permission: ${mod}.read`, "forbidden");
    return await runCustomReport(user, rep.entity, rep.config);
  }
  if (!can(user, "admin.update")) throw new ApiError(403, "Forbidden", "forbidden");
  if (!body?.entity || !body?.config) throw bad("entity and config are required");
  return await runCustomReport(user, String(body.entity), body.config);
}, { perm: "reports.read" });

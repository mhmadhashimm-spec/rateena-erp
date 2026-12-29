import { route, ApiError } from "@/lib/api";
import { REPORT_MAP, defaultRange } from "@/lib/reports";
import { can, audit } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = route(async ({ req, params, user, ip }) => {
  const def = REPORT_MAP[params.name];
  if (!def) throw new ApiError(404, "Unknown report");
  if (def.mod !== "ops" && !can(user, `${def.mod}.read`)) throw new ApiError(403, "No access to this report's data", "forbidden");
  const sp = req.nextUrl.searchParams;
  const d = defaultRange();
  const from = sp.get("from") || d.from, to = sp.get("to") || d.to;
  if (sp.get("export")) {
    if (!can(user, "reports.export")) throw new ApiError(403, "No export permission", "forbidden");
    await audit(user, "export", "report", def.key, `Exported report ${def.title[0]}`, { from, to }, undefined, ip);
  }
  return { key: def.key, title: def.title, from, to, dates: def.dates, ...(await def.run(from, to, user)) };
}, { perm: "reports.read" });

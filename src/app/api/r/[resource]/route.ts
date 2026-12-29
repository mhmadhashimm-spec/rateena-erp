import { route } from "@/lib/api";
import { getRes, listRows, createRow } from "@/lib/crud";
import { resPerm } from "@/lib/resources";
import { can, audit } from "@/lib/auth";
import { ApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

export const GET = route(async ({ req, params, user, ip }) => {
  const r = getRes(params.resource);
  const sp = req.nextUrl.searchParams;
  if (sp.get("export") && !can(user, resPerm(r, "export"))) throw new ApiError(403, "No export permission", "forbidden");
  if (sp.get("export")) await audit(user, "export", r.key, null, `Exported ${r.title[0]}`, undefined, undefined, ip);
  return listRows(r, sp, user);
}, { perm: (c) => resPerm(getRes(c.params.resource), "read") });

export const POST = route(async ({ params, body, user, ip }) => {
  const r = getRes(params.resource);
  return createRow(r, body, user, ip);
}, { perm: (c) => resPerm(getRes(c.params.resource), "create") });

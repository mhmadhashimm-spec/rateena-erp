import fs from "node:fs";
import { route, ApiError } from "@/lib/api";
import { backupPath } from "@/lib/admin-actions";
import { audit } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const GET = route(async ({ params, user, ip }) => {
  const f = backupPath(params.name);
  if (!fs.existsSync(f)) throw new ApiError(404, "Not found");
  await audit(user, "export", "backup", params.name, "Downloaded backup", undefined, undefined, ip);
  return new Response(new Uint8Array(fs.readFileSync(f)), { headers: { "content-type": "application/sql", "content-disposition": `attachment; filename="${params.name}"` } });
}, { perm: "admin.export" });

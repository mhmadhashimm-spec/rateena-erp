import fs from "node:fs";
import path from "node:path";
import { route, ApiError } from "@/lib/api";
import { q1 } from "@/lib/sql";
import { audit } from "@/lib/auth";
import { STORAGE_DIR } from "@/lib/security";

export const dynamic = "force-dynamic";
const UP = path.join(STORAGE_DIR, "uploads");

async function load(id: string, user: { id: number; roleKey: string }) {
  const d = await q1("SELECT * FROM documents WHERE id=$1", [parseInt(id, 10)]);
  if (!d) throw new ApiError(404, "Document not found");
  const ok = ["super_admin", "owner"].includes(user.roleKey) || d.accessLevel === "all" || (d.allowedRoles as string[]).includes(user.roleKey) || d.uploadedBy === user.id;
  if (!ok) throw new ApiError(403, "You do not have access to this document", "forbidden");
  return d;
}

export const GET = route(async ({ params, user, req, ip }) => {
  const d = await load(params.id, user);
  await audit(user, "download", "document", d.id, `Downloaded ${d.fileName}`, undefined, undefined, ip).catch(() => {});
  const buf = fs.readFileSync(path.join(UP, d.storedName));
  const inline = req.nextUrl.searchParams.get("inline") && /^(image\/|application\/pdf)/.test(d.mimeType ?? "");
  return new Response(new Uint8Array(buf), { headers: {
    "content-type": inline ? d.mimeType : "application/octet-stream",
    "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(d.fileName)}`, "x-content-type-options": "nosniff", "cache-control": "private, max-age=60" } });
}, { perm: "documents.read" });

export const PATCH = route(async ({ params, user, body, ip }) => {
  const d = await load(params.id, user);
  const roles: string[] = Array.isArray(body.allowedRoles) ? body.allowedRoles : d.allowedRoles;
  await (await import("@/lib/sql")).q("UPDATE documents SET title=COALESCE($1,title), category=COALESCE($2,category), tags=COALESCE($3,tags), allowed_roles=$4, access_level=$5 WHERE id=$6",
    [body.title || null, body.category || null, body.tags ?? null, JSON.stringify(roles), roles.length ? "restricted" : "all", d.id]);
  await audit(user, "update", "document", d.id, `Updated document ${d.title}`, undefined, undefined, ip);
  return { ok: true };
}, { perm: "documents.update" });

export const DELETE = route(async ({ params, user, ip }) => {
  const d = await load(params.id, user);
  await (await import("@/lib/sql")).q("DELETE FROM documents WHERE id=$1", [d.id]);
  fs.rmSync(path.join(UP, d.storedName), { force: true });
  await audit(user, "delete", "document", d.id, `Deleted document ${d.title}`, undefined, undefined, ip);
  return { ok: true };
}, { perm: "documents.delete" });

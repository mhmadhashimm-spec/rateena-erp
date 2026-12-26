import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { route, ApiError } from "@/lib/api";
import { q, q1, num } from "@/lib/sql";
import { audit } from "@/lib/auth";
import { STORAGE_DIR } from "@/lib/security";
import { bad } from "@/lib/posting";

export const dynamic = "force-dynamic";
const UP = path.join(STORAGE_DIR, "uploads");

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const where: string[] = []; const p: unknown[] = [];
  const add = (v: unknown) => { p.push(v); return `$${p.length}`; };
  if (sp.get("q")) { const x = add(`%${sp.get("q")}%`); where.push(`(d.title ILIKE ${x} OR d.file_name ILIKE ${x} OR d.tags ILIKE ${x})`); }
  if (sp.get("category")) where.push(`d.category = ${add(sp.get("category"))}`);
  if (sp.get("entityType")) where.push(`d.entity_type = ${add(sp.get("entityType"))}`);
  if (sp.get("entityId")) where.push(`d.entity_id = ${add(num(sp.get("entityId")))}`);
  if (!["super_admin", "owner"].includes(user.roleKey)) where.push(`(d.access_level='all' OR d.allowed_roles ? ${add(user.roleKey)} OR d.uploaded_by = ${add(user.id)})`);
  const rows = await q(`SELECT d.id, d.title, d.category, d.entity_type, d.entity_id, d.file_name, d.mime_type, d.size, d.access_level, d.allowed_roles, d.tags, d.created_at, u.name AS uploader
    FROM documents d LEFT JOIN users u ON u.id=d.uploaded_by ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY d.created_at DESC LIMIT 300`, p);
  return { rows };
}, { perm: "documents.read" });

export const POST = route(async ({ req, user, ip }) => {
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw bad("Choose a file to upload");
  if (file.size > 25 * 1024 * 1024) throw bad("File is too large (max 25 MB)");
  const ext = path.extname(file.name).toLowerCase();
  if ([".exe", ".bat", ".cmd", ".sh", ".js", ".mjs", ".msi", ".php", ".php5", ".phtml", ".html", ".htm", ".xhtml", ".svg", ".jar", ".com", ".scr", ".jsp", ".asp", ".aspx"].includes(ext)) throw bad("This file type is not allowed");
  fs.mkdirSync(UP, { recursive: true });
  const stored = crypto.randomUUID() + ext;
  fs.writeFileSync(path.join(UP, stored), Buffer.from(await file.arrayBuffer()));
  const roles = String(fd.get("allowedRoles") ?? "").split(",").filter(Boolean);
  const entityId = fd.get("entityId") ? num(fd.get("entityId")) : null;
  const d = await q1(
    `INSERT INTO documents (title, category, entity_type, entity_id, file_name, stored_name, mime_type, size, access_level, allowed_roles, tags, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [String(fd.get("title") || file.name), String(fd.get("category") || "other"), fd.get("entityType") || null, entityId, file.name, stored, file.type || null, file.size,
      roles.length ? "restricted" : "all", JSON.stringify(roles), fd.get("tags") || null, user.id]);
  await audit(user, "create", "document", d.id, `Uploaded ${file.name}`, undefined, undefined, ip);
  return { id: d.id };
}, { perm: "documents.create" });
void ApiError;

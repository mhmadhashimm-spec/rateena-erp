import { route, bad } from "@/lib/api";
import { q, q1 } from "@/lib/sql";
import { can, ApiError } from "@/lib/auth";
import { validateReportConfig } from "@/lib/customize-server";
import { RES } from "@/lib/resources";

export const dynamic = "force-dynamic";

const mapRep = (r: any) => r ? ({ ...r, nameEn: r.name_en ?? r.nameEn ?? "", nameAr: r.name_ar ?? r.nameAr ?? "",
  isActive: r.is_active ?? r.isActive ?? true, createdBy: r.created_by ?? r.createdBy }) : r;

const visibleSql = (user: any) =>
  can(user, "admin.read") ? "TRUE" : `(shared OR created_by = ${Number(user.id)})`;

const cleanReport = (b: any) => {
  const entity = String(b?.entity ?? "");
  if (!RES[entity]) throw bad("Unknown record type");
  const nameAr = String(b.nameAr ?? "").trim(), nameEn = String(b.nameEn ?? "").trim();
  if (!nameAr && !nameEn) throw bad("Report name is required (Arabic or English)");
  const config = validateReportConfig(entity, b.config ?? {});
  return { entity, nameAr, nameEn, config, shared: b.shared !== false, isActive: b.isActive !== false };
};

/** GET → reports visible to the user (all when admin.read, else own + shared). */
export const GET = route(async ({ user }) => {
  const rows = await q(`SELECT * FROM custom_reports WHERE ${visibleSql(user)} ORDER BY id DESC`);
  return { reports: rows.map(mapRep) };
});

export const POST = route(async ({ body, user }) => {
  const r = cleanReport(body);
  const row = await q1(
    `INSERT INTO custom_reports (name_en,name_ar,entity,config,shared,is_active,created_by,created_at,updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,now(),now()) RETURNING *`,
    [r.nameEn, r.nameAr, r.entity, JSON.stringify(r.config), r.shared, r.isActive, user.id]);
  return { report: mapRep(row) };
}, { perm: "admin.update" });

export const PATCH = route(async ({ body, user }) => {
  const id = Number(body?.id);
  if (!id) throw bad("id is required");
  if (!can(user, "admin.read")) {
    const own = await q1(`SELECT id FROM custom_reports WHERE id=$1 AND created_by=$2`, [id, user.id]);
    if (!own) throw new ApiError(403, "Forbidden", "forbidden");
  }
  const r = cleanReport(body);
  const row = await q1(
    `UPDATE custom_reports SET name_en=$1,name_ar=$2,entity=$3,config=$4,shared=$5,is_active=$6,updated_at=now() WHERE id=$7 RETURNING *`,
    [r.nameEn, r.nameAr, r.entity, JSON.stringify(r.config), r.shared, r.isActive, id]);
  if (!row) throw bad("Report not found");
  return { report: mapRep(row) };
}, { perm: "admin.update" });

export const DELETE = route(async ({ body, user }) => {
  if (!can(user, "admin.delete")) throw new ApiError(403, "Forbidden", "forbidden");
  const id = Number(body?.id);
  if (!id) throw bad("id is required");
  if (!can(user, "admin.read")) {
    const own = await q1(`SELECT id FROM custom_reports WHERE id=$1 AND created_by=$2`, [id, user.id]);
    if (!own) throw new ApiError(403, "Forbidden", "forbidden");
  }
  await q(`DELETE FROM custom_reports WHERE id=$1`, [id]);
  return { ok: true };
}, { perm: "admin.delete" });

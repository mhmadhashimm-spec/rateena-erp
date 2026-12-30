import { route, bad } from "@/lib/api";
import { q, q1 } from "@/lib/sql";
import { can, ApiError } from "@/lib/auth";
import { CF_TYPES, type CfType } from "@/lib/customize";
import { isCustomEntity, loadDefs } from "@/lib/customize-server";

export const dynamic = "force-dynamic";

const cleanDef = (b: any, partial = false) => {
  const labelEn = String(b.labelEn ?? "").trim(), labelAr = String(b.labelAr ?? "").trim();
  if (!partial && !labelEn && !labelAr) throw bad("Field label is required (Arabic or English)");
  const type = (b.type ?? "text") as CfType;
  if (!CF_TYPES.includes(type)) throw bad("Invalid field type");
  let options: string[] = [];
  if (type === "select") {
    const rawArr: any[] = Array.isArray(b.options) ? b.options : String(b.options ?? "").split("\n");
    options = Array.from(new Set<string>(rawArr.map((x: any) => String(x).trim()))).filter((x: string) => x.length > 0);
    if (!partial && !options.length) throw bad("Choice list needs at least one option");
  }
  return { labelEn, labelAr, type, options,
    required: b.required === true, showInList: b.showInList === true,
    isActive: b.isActive !== false, sort: Math.trunc(Number(b.sort) || 0) };
};

const mapDef = (r: any) => r ? ({ id: r.id, entity: r.entity, labelEn: r.label_en ?? r.labelEn ?? "", labelAr: r.label_ar ?? r.labelAr ?? "",
  type: r.type, options: Array.isArray(r.options) ? r.options : [], required: !!r.required,
  showInList: !!(r.show_in_list ?? r.showInList), isActive: r.is_active ?? r.isActive ?? true, sort: r.sort ?? 0 }) : r;

/** GET ?entity=customers → active defs for forms; ?all=1 (admin.update) → every def. */
export const GET = route(async ({ req, user }) => {
  const entity = req.nextUrl.searchParams.get("entity");
  if (req.nextUrl.searchParams.get("all") === "1") {
    if (!can(user, "admin.update")) throw new ApiError(403, "Forbidden", "forbidden");
    const rows = await q(`SELECT * FROM custom_field_defs ORDER BY entity, sort, id`);
    return { defs: rows.map(mapDef) };
  }
  if (!entity || !isCustomEntity(entity)) return { defs: [] };
  return { defs: await loadDefs(entity, true) };
});

export const POST = route(async ({ body, user }) => {
  if (!can(user, "admin.update")) throw new ApiError(403, "You do not have permission: admin.update", "forbidden");
  const entity = String(body?.entity ?? "");
  if (!isCustomEntity(entity)) throw bad("Custom fields are not available for this record type");
  const d = cleanDef(body);
  const row = await q1(
    `INSERT INTO custom_field_defs (entity,label_en,label_ar,type,options,required,show_in_list,is_active,sort,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [entity, d.labelEn, d.labelAr, d.type, JSON.stringify(d.options), d.required, d.showInList, d.isActive, d.sort, user.id]);
  return { def: mapDef(row) };
}, { perm: "admin.update" });

export const PATCH = route(async ({ body, user }) => {
  if (!can(user, "admin.update")) throw new ApiError(403, "Forbidden", "forbidden");
  const id = Number(body?.id);
  if (!id) throw bad("id is required");
  const ex = await q1(`SELECT * FROM custom_field_defs WHERE id=$1`, [id]);
  if (!ex) throw bad("Field not found");
  const d = cleanDef({ ...ex, ...body, labelEn: body.labelEn ?? ex.label_en, labelAr: body.labelAr ?? ex.label_ar,
    type: body.type ?? ex.type, options: body.options ?? ex.options,
    required: body.required ?? ex.required, showInList: body.showInList ?? ex.show_in_list,
    isActive: body.isActive ?? ex.is_active, sort: body.sort ?? ex.sort });
  const row = await q1(
    `UPDATE custom_field_defs SET label_en=$1,label_ar=$2,type=$3,options=$4,required=$5,show_in_list=$6,is_active=$7,sort=$8 WHERE id=$9 RETURNING *`,
    [d.labelEn, d.labelAr, d.type, JSON.stringify(d.options), d.required, d.showInList, d.isActive, d.sort, id]);
  return { def: mapDef(row) };
}, { perm: "admin.update" });

export const DELETE = route(async ({ body, user }) => {
  if (!can(user, "admin.delete")) throw new ApiError(403, "Forbidden", "forbidden");
  const id = Number(body?.id);
  if (!id) throw bad("id is required");
  await q(`DELETE FROM custom_field_defs WHERE id=$1`, [id]);
  return { ok: true };
}, { perm: "admin.delete" });

// Server-side customization engine: custom-field storage (EAV) + custom report runner.
// All field/entity names are validated against resource whitelists; values are parameterized.
import { q, toSnake, num, type Db } from "@/lib/sql";
import { RES, type F } from "@/lib/resources";
import { bad } from "@/lib/posting";
import { scopedBranchId, type BranchUser } from "@/lib/branch";
import {
  CUSTOM_ENTITY_KEYS, REPORT_EXCLUDED, REPORT_OPS, cfKey, cfIdOf, cfLabel, validateCfValue, cfStoredValue,
  type CustomFieldDef, type CustomReportConfig,
} from "@/lib/customize";

const qi = (c: string) => `"${c}"`;

// ---------------- custom field defs ----------------
export async function loadDefs(entity: string, activeOnly = true, c?: Db): Promise<CustomFieldDef[]> {
  const rows: any[] = await q(
    `SELECT id, entity, label_en, label_ar, type, options, required, show_in_list, is_active, sort
     FROM custom_field_defs WHERE entity=$1 ${activeOnly ? "AND is_active" : ""} ORDER BY sort, id`, [entity], c);
  return rows.map((r) => ({ id: r.id, entity: r.entity, labelEn: r.labelEn ?? r.label_en ?? "", labelAr: r.labelAr ?? r.label_ar ?? "", type: r.type,
    options: Array.isArray(r.options) ? r.options : [], required: !!r.required, showInList: !!(r.showInList ?? r.show_in_list), isActive: r.isActive ?? r.is_active ?? true, sort: r.sort ?? 0 }));
}

export async function loadDefsByIds(ids: number[], c?: Db): Promise<CustomFieldDef[]> {
  if (!ids.length) return [];
  const rows: any[] = await q(`SELECT id, entity, label_en, label_ar, type, options, required, show_in_list, is_active, sort FROM custom_field_defs WHERE id = ANY($1)`, [ids], c);
  return rows.map((r) => ({ id: r.id, entity: r.entity, labelEn: r.labelEn ?? r.label_en ?? "", labelAr: r.labelAr ?? r.label_ar ?? "", type: r.type,
    options: Array.isArray(r.options) ? r.options : [], required: !!r.required, showInList: !!(r.showInList ?? r.show_in_list), isActive: r.isActive ?? r.is_active ?? true, sort: r.sort ?? 0 }));
}

export const isCustomEntity = (key: string) =>
  (CUSTOM_ENTITY_KEYS as readonly string[]).includes(key) && !!RES[key];

/** Attach row.customValues = { "cf_<id>": value } for a list of rows of one entity. */
export async function attachCustomValues(rows: any[], entity: string, c?: Db) {
  if (!rows?.length) return rows;
  const ids = rows.map((r) => r.id).filter((x: any) => x != null);
  if (!ids.length) return rows;
  let vals: any[] = [];
  try {
    vals = await q(
      `SELECT v.entity_id AS "entityId", v.field_id AS "fieldId", v.value_text AS "valueText", v.value_number AS "valueNumber", v.value_date AS "valueDate", d.type
       FROM custom_field_values v JOIN custom_field_defs d ON d.id=v.field_id
       WHERE v.entity=$1 AND v.entity_id = ANY($2)`, [entity, ids], c);
  } catch { return rows; } // table may not exist yet during first migration window
  const byId = new Map<number, Record<string, any>>();
  for (const v of vals) {
    const eid = v.entityId ?? v.entity_id, fid = v.fieldId ?? v.field_id;
    const m = byId.get(eid) ?? {}; m[cfKey(fid)] = cfStoredValue(v, v); byId.set(eid, m);
  }
  for (const r of rows) r.customValues = byId.get(r.id) ?? {};
  return rows;
}

/** Validate + persist submitted custom values for one record inside transaction client c. */
export async function saveCustomValues(c: Db, entity: string, entityId: number, custom: any, mode: "create" | "update") {
  if (!custom || typeof custom !== "object" || Array.isArray(custom)) return;
  const entries = Object.entries(custom).map(([k, v]) => ({ id: cfIdOf(String(k)) ?? (Number(k) || null), v }));
  const ids = entries.map((e) => e.id).filter((x): x is number => x != null);
  const defs = await loadDefsByIds(ids, c);
  const byId = new Map(defs.map((d) => [d.id, d]));
  const submitDefs: CustomFieldDef[] = [];
  for (const e of entries) {
    if (e.id == null) throw bad(`Unknown custom field: ${e.id}`);
    const def = byId.get(e.id);
    if (!def || def.entity !== entity) throw bad(`Unknown custom field for ${entity}`);
    if (!def.isActive && mode === "create") continue;
    submitDefs.push(def);
    let stored;
    try { stored = validateCfValue(def, e.v); } catch (err: any) { throw bad(err.message); }
    if (stored.text == null && stored.number == null && stored.date == null) {
      await c.query(`DELETE FROM custom_field_values WHERE entity=$1 AND entity_id=$2 AND field_id=$3`, [entity, entityId, def.id]);
    } else {
      await c.query(
        `INSERT INTO custom_field_values (field_id, entity, entity_id, value_text, value_number, value_date)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (entity, entity_id, field_id) DO UPDATE SET value_text=EXCLUDED.value_text, value_number=EXCLUDED.value_number, value_date=EXCLUDED.value_date`,
        [def.id, entity, entityId, stored.text, stored.number, stored.date]);
    }
  }
  if (mode === "create") {
    const submittedIds = new Set(submitDefs.map((d) => d.id));
    const allActive = await loadDefs(entity, true, c);
    for (const d of allActive) if (d.required && !submittedIds.has(d.id)) {
      throw bad(`${d.labelAr || d.labelEn} مطلوب`);
    }
  }
}

export async function deleteCustomValues(c: Db, entity: string, entityId: number) {
  await c.query(`DELETE FROM custom_field_values WHERE entity=$1 AND entity_id=$2`, [entity, entityId]);
}

// ---------------- custom reports ----------------
export interface ColSpec { key: string; label: [string, string]; kind: "number" | "money" | "date" | "text" | "ref"; f?: F; def?: CustomFieldDef }

export function reportableFields(entity: string): ColSpec[] {
  const r = RES[entity];
  if (!r) return [];
  return r.fields.filter((f) => !f.enc && f.t !== "ids" && f.t !== "datetime")
    .map((f) => ({ key: f.k, label: f.l, kind: (f.t === "money" ? "money" : f.t === "number" ? "number" : f.t === "date" ? "date" : f.t === "ref" ? "ref" : "text") as ColSpec["kind"], f }));
}

export async function resolveColumns(entity: string, keys: string[], c?: Db): Promise<ColSpec[]> {
  const std = new Map(reportableFields(entity).map((s) => [s.key, s]));
  const out: ColSpec[] = [];
  const cfIds = keys.map(cfIdOf).filter((x): x is number => x != null);
  const defs = cfIds.length ? await loadDefsByIds(cfIds, c) : [];
  const defById = new Map(defs.map((d) => [d.id, d]));
  for (const k of keys) {
    const id = cfIdOf(k);
    if (id != null) {
      const d = defById.get(id);
      if (!d || d.entity !== entity) throw bad(`Unknown column: ${k}`);
      out.push({ key: k, label: cfLabel(d), kind: d.type === "number" ? "number" : d.type === "date" ? "date" : "text", def: d });
    } else {
      const s = std.get(k);
      if (!s) throw bad(`Unknown column: ${k}`);
      out.push(s);
    }
  }
  return out;
}

export function validateReportConfig(entity: string, raw: any): CustomReportConfig {
  const r = RES[entity];
  if (!r || REPORT_EXCLUDED.has(entity)) throw bad(`Reports are not available for: ${entity}`);
  const cfg: CustomReportConfig = (raw && typeof raw === "object") ? raw : { columns: [] };
  if (!Array.isArray(cfg.columns) || !cfg.columns.length || cfg.columns.length > 20) throw bad("Report needs between 1 and 20 columns");
  cfg.columns = [...new Set(cfg.columns.map(String))];
  for (const flt of cfg.filters ?? []) {
    if (!flt?.field || !REPORT_OPS.some((o) => o.key === flt.op)) throw bad("Invalid report filter");
  }
  if (cfg.groupBy && !cfg.columns.includes(cfg.groupBy) && !reportableFields(entity).some((s) => s.key === cfg.groupBy) && cfIdOf(cfg.groupBy) == null) {
    throw bad("Invalid group-by field");
  }
  if (cfg.aggregate && !["sum", "count", "avg"].includes(cfg.aggregate.fn)) throw bad("Invalid aggregate function");
  if (cfg.chart === "bar" && !cfg.groupBy) throw bad("Bar chart needs a group-by field");
  if (cfg.groupBy && !cfg.aggregate) cfg.aggregate = { fn: "count" };
  return cfg;
}

function labelExprLocal(rKey: string): string {
  const t = RES[rKey];
  const cols = t.label.map((c) => `t.${qi(toSnake(c))}::text`);
  return cols.length > 1 ? `concat_ws(' · ', ${cols.join(", ")})` : cols[0];
}

export async function runCustomReport(user: any, entity: string, rawConfig: any) {
  const cfg = validateReportConfig(entity, rawConfig);
  const r = RES[entity];
  const grouped = !!cfg.groupBy;
  const agg = cfg.aggregate ?? { fn: "sum" as const, field: cfg.columns.find((k) => reportableFields(entity).find((s) => s.key === k)?.kind === "number" || reportableFields(entity).find((x) => x.key === k)?.kind === "money") };
  const needed = [...new Set([...cfg.columns, ...(grouped ? [cfg.groupBy!] : [])])];
  const specs = await resolveColumns(entity, needed);
  const specByKey = new Map(specs.map((s) => [s.key, s]));
  if (grouped && cfg.aggregate && cfg.aggregate.fn !== "count") {
    const af = cfg.aggregate.field;
    if (!af || !specByKey.has(af)) { /* agg field may equal group or a numeric col not in columns */ }
    if (af && !specByKey.has(af)) {
      const extra = await resolveColumns(entity, [af]);
      if (extra[0].kind !== "number" && extra[0].kind !== "money") throw bad("Aggregate field must be numeric");
      specs.push(extra[0]); specByKey.set(af, extra[0]);
    }
  }

  const params: unknown[] = [];
  const add = (v: unknown) => { params.push(v); return `$${params.length}`; };
  const joins: string[] = [];
  const selectList: string[] = ["t.id AS __id"];
  for (const s of specs) {
    if (s.def) {
      const alias = `cv${s.def.id}`;
      joins.push(`LEFT JOIN custom_field_values ${alias} ON ${alias}.entity=${add(entity)} AND ${alias}.entity_id=t.id AND ${alias}.field_id=${add(s.def.id)}`);
      const colName = s.def.type === "number" ? "value_number" : s.def.type === "date" ? "value_date" : "value_text";
      selectList.push(`${alias}.${colName} AS ${qi(s.key)}`);
    } else {
      selectList.push(`t.${qi(toSnake(s.key))} AS ${qi(s.key)}`);
    }
  }
  // branch scope (same semantics as generic resources)
  let bw = "";
  const sb = scopedBranchId(user as BranchUser);
  if (sb != null) {
    if (r.branch === "strict") bw = `WHERE t.branch_id=${add(sb)}`;
    else if (r.branch === "shared") bw = `WHERE (t.branch_id IS NULL OR t.branch_id=${add(sb)})`;
    else if (r.key === "stock_movements") bw = `WHERE t.warehouse_id IN (SELECT id FROM warehouses WHERE branch_id IS NULL OR branch_id=${add(sb)})`;
  }
  const inner = `SELECT ${selectList.join(", ")} FROM ${r.table} t ${joins.join(" ")} ${bw}`;

  const filterSql = (needKey?: string): string => {
    const parts: string[] = [];
    for (const flt of cfg.filters ?? []) {
      const spec = specByKey.get(flt.field);
      if (!spec && flt.field !== "__id") continue;
      const ex = `s.${qi(flt.field)}`;
      const v = String(flt.value ?? "");
      const isNum = spec?.kind === "number" || spec?.kind === "money";
      const cast = isNum ? "::numeric" : spec?.kind === "date" ? "::date" : "::text";
      switch (flt.op) {
        case "eq": parts.push(isNum ? `${ex}${cast} = ${add(Number(v))}` : `${ex}${cast} = ${add(v)}`); break;
        case "ne": parts.push(isNum ? `${ex}${cast} <> ${add(Number(v))}` : `${ex}${cast} <> ${add(v)}`); break;
        case "contains": parts.push(`${ex}::text ILIKE ${add(`%${v}%`)}`); break;
        case "gte": parts.push(isNum ? `${ex}${cast} >= ${add(Number(v))}` : `${ex}${cast} >= ${add(v)}`); break;
        case "lte": parts.push(isNum ? `${ex}${cast} <= ${add(Number(v))}` : `${ex}${cast} <= ${add(v)}`); break;
        case "between": parts.push(isNum ? `(${ex}${cast} >= ${add(Number(v))} AND ${ex}${cast} <= ${add(Number(flt.value2))})` : `(${ex}${cast} >= ${add(v)} AND ${ex}${cast} <= ${add(flt.value2)})`); break;
        case "empty": parts.push(`(${ex} IS NULL OR ${ex}::text = '')`); break;
        case "notempty": parts.push(`(${ex} IS NOT NULL AND ${ex}::text <> '')`); break;
      }
    }
    return parts.length ? `WHERE ${parts.join(" AND ")}` : "";
  };

  if (grouped) {
    const g = cfg.groupBy!;
    const fn = (agg as any).fn as string;
    const aggField = (agg as any).field as string | undefined;
    const aggExpr = fn === "count" ? `COUNT(*)::numeric`
      : fn === "avg" ? `AVG(s.${qi(aggField!)}::numeric)`
      : `COALESCE(SUM(s.${qi(aggField!)}::numeric),0)`;
    const rows: any[] = await q(
      `SELECT s.${qi(g)} AS "grp", ${aggExpr} AS "val", COUNT(*) AS "cnt" FROM (${inner}) s ${filterSql()} GROUP BY s.${qi(g)} ORDER BY "val" DESC NULLS LAST LIMIT 500`, params);
    // resolve ref labels for the group key
    const gspec = specByKey.get(g);
    if (gspec?.kind === "ref" && gspec.f?.ref && RES[gspec.f.ref]) {
      const ids = [...new Set(rows.map((x) => Number(x.grp)).filter((x) => Number.isFinite(x)))];
      if (ids.length) {
        const labels: any[] = await q(`SELECT t.id, ${labelExprLocal(gspec.f.ref)} AS label FROM ${RES[gspec.f.ref].table} t WHERE t.id = ANY($1)`, [ids]);
        const m = new Map(labels.map((l) => [l.id, l.label]));
        for (const x of rows) x.grp = m.get(Number(x.grp)) ?? x.grp;
      }
    }
    const gLabel = specByKey.get(g)?.label ?? [g, g];
    const aLabel: [string, string] = fn === "count" ? ["Count", "العدد"] : fn === "avg" ? [`Average of ${aggField}`, `متوسط ${aggField}`] : [`Total of ${aggField}`, `مجموع ${aggField}`];
    return {
      columns: [
        { key: "__group", label: gLabel, kind: "text" },
        { key: "__value", label: aLabel, kind: "number" },
        { key: "__count", label: ["Records", "سجلات"], kind: "number" },
      ],
      rows: rows.map((x) => ({ __group: x.grp ?? "—", __value: x.val == null ? null : Number(x.val), __count: Number(x.cnt ?? 0) })),
      truncated: false,
    };
  }

  const outCols = cfg.columns.map((k) => specByKey.get(k)!).filter(Boolean);
  const rowsRaw: any[] = await q(`SELECT * FROM (${inner}) s ${filterSql()} ORDER BY s.__id DESC LIMIT 2001`, params);
  const truncated = rowsRaw.length > 2000;
  const rows = rowsRaw.slice(0, 2000);
  // resolve ref labels
  for (const s of outCols) {
    if (s.kind !== "ref" || !s.f?.ref || !RES[s.f.ref]) continue;
    const ids = [...new Set(rows.map((x) => x[s.key]).filter((x) => x != null).map(Number))];
    if (!ids.length) continue;
    const labels: any[] = await q(`SELECT t.id, ${labelExprLocal(s.f.ref)} AS label FROM ${RES[s.f.ref].table} t WHERE t.id = ANY($1)`, [ids]);
    const m = new Map(labels.map((l) => [l.id, l.label]));
    for (const x of rows) if (x[s.key] != null) x[s.key] = m.get(Number(x[s.key])) ?? x[s.key];
  }
  const totals: Record<string, number> = {};
  for (const s of outCols) if (s.kind === "number" || s.kind === "money") totals[s.key] = rows.reduce((a, x) => a + num(x[s.key]), 0);
  return {
    columns: outCols.map((s) => ({ key: s.key, label: s.label, kind: s.kind })),
    rows, totals, truncated,
  };
}

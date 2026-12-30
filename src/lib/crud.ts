import { q, q1, tx, toSnake, num, today, type Db } from "@/lib/sql";
import { RES, type F, type R } from "@/lib/resources";
import { bad, nextNumber } from "@/lib/posting";
import { ApiError, audit } from "@/lib/auth";
import { encrypt, decrypt } from "@/lib/security";
import { HOOKS } from "@/lib/hooks";
import { pool } from "@/db";
import { scopedBranchId, stampBranch, assertCanSeeBranch, branchById, type BranchUser } from "@/lib/branch";
import { attachCustomValues, saveCustomValues, deleteCustomValues, isCustomEntity } from "@/lib/customize-server";

const col = (k: string) => toSnake(k);
const qi = (c: string) => `"${c}"`;

export function getRes(key: string): R {
  const r = RES[key];
  if (!r) throw new ApiError(404, "Unknown resource");
  return r;
}


function resolveDefault(f: F) {
  if (f.auto === "today" || f.def === "today") return today();
  if (f.auto === "now" || f.def === "now") return new Date().toISOString();
  return f.def;
}

function coerce(f: F, v: any): any {
  if (v === "" || v === undefined || v === null) return null;
  const label = f.l[0];
  switch (f.t) {
    case "number": case "money": {
      const n = typeof v === "number" ? v : parseFloat(String(v));
      if (!Number.isFinite(n)) throw bad(`${label}: must be a number`);
      if (f.min != null && n < f.min) throw bad(`${label}: must be ≥ ${f.min}`);
      if (f.max != null && n > f.max) throw bad(`${label}: must be ≤ ${f.max}`);
      if (f.t === "money" && n < 0) throw bad(`${label}: cannot be negative`);
      return n;
    }
    case "ref": {
      const n = parseInt(String(v), 10);
      if (!Number.isFinite(n)) throw bad(`${label}: invalid selection`);
      return n;
    }
    case "select":
      if (f.opts && !f.opts.includes(String(v))) throw bad(`${label}: invalid value '${v}'`);
      return String(v);
    case "bool": return v === true || v === "true" || v === 1 || v === "1";
    case "date":
      if (!/^\d{4}-\d{2}-\d{2}/.test(String(v))) throw bad(`${label}: invalid date`);
      return String(v).slice(0, 10);
    case "datetime": {
      const d = new Date(String(v));
      if (isNaN(d.getTime())) throw bad(`${label}: invalid date/time`);
      return d.toISOString();
    }
    case "time":
      if (!/^\d{2}:\d{2}$/.test(String(v))) throw bad(`${label}: invalid time (HH:MM)`);
      return String(v);
    case "email":
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v))) throw bad(`${label}: invalid email`);
      return String(v).trim();
    case "ids":
      if (!Array.isArray(v)) throw bad(`${label}: invalid list`);
      return JSON.stringify(v.map((x) => parseInt(String(x), 10)).filter(Number.isFinite));
    default: {
      const s = String(v).trim();
      if (s.length > 5000) throw bad(`${label}: too long`);
      return f.enc ? encrypt(s) : s;
    }
  }
}

function sanitize(r: R, data: any, mode: "create" | "update", userId: number): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of r.fields) {
    const c = col(f.k);
    if (mode === "create") {
      if (f.auto === "user") { out[c] = data?.[f.k] && !f.hide ? coerce(f, data[f.k]) : userId; if (out[c] == null) out[c] = userId; continue; }
      if (f.ro) { const d = resolveDefault(f); if (d !== undefined) out[c] = coerce(f, d); continue; }
    } else if (f.ro || (f.auto && f.hide)) continue;
    let v = data?.[f.k];
    if (v === undefined) {
      if (mode === "update") continue;
      v = resolveDefault(f);
    }
    const val = coerce(f, v);
    if (val === null && f.req) throw bad(`${f.l[0]} is required`);
    if (val === null && ["number", "money", "select", "bool", "ids"].includes(f.t) && f.k !== "latitude" && f.k !== "longitude") continue;
    out[c] = val;
  }
  if (mode === "create") for (const f of r.fields) if (f.req && out[col(f.k)] == null && !f.ro) throw bad(`${f.l[0]} is required`);
  return out;
}

const selectCols = (r: R, withEnc = false) =>
  ["t.id", ...r.fields.filter((f) => withEnc || !f.enc).map((f) => `t.${qi(col(f.k))}`), "t.created_at"].join(", ");

function decryptRow(r: R, row: any) {
  for (const f of r.fields) if (f.enc && row[f.k] != null) row[f.k] = decrypt(row[f.k]);
  return row;
}

export function labelExpr(r: R, alias = "t") {
  const cols = r.label.map((c) => `${alias}.${qi(c)}::text`);
  return cols.length > 1 ? `concat_ws(' · ', ${cols.join(", ")})` : cols[0];
}

async function resolveRefs(r: R, rows: any[], c: Db = pool as unknown as Db) {
  const refs: Record<string, Record<string, string>> = {};
  for (const f of r.fields.filter((x) => x.t === "ref" || (x.t === "ids" && x.ref))) {
    const ids = new Set<number>();
    for (const row of rows) {
      const v = row[f.k];
      if (Array.isArray(v)) v.forEach((x) => ids.add(x)); else if (v != null) ids.add(v);
    }
    if (!ids.size) continue;
    const target = RES[f.ref!];
    if (!target) continue;
    const labels = await q(`SELECT t.id, ${labelExpr(target)} AS label FROM ${target.table} t WHERE t.id = ANY($1)`, [Array.from(ids)], c);
    refs[f.k] = Object.fromEntries(labels.map((l: any) => [l.id, l.label]));
  }
  return refs;
}

function branchWhere(r: R, user: BranchUser | null | undefined, add: (v: unknown) => string): string | null {
  const sb = user ? scopedBranchId(user) : null;
  if (sb == null) return null;
  if (r.key === "branches") return `t.id = ${add(sb)}`;
  if (r.key === "users") return `(t.branch_id IS NULL OR t.branch_id = ${add(sb)})`;
  if (r.branch === "strict") return `t.branch_id = ${add(sb)}`;
  if (r.branch === "shared") return `(t.branch_id IS NULL OR t.branch_id = ${add(sb)})`;
  if (r.key === "stock_movements") return `t.warehouse_id IN (SELECT id FROM warehouses WHERE branch_id IS NULL OR branch_id = ${add(sb)})`;
  return null;
}

export async function listRows(r: R, sp: URLSearchParams, user?: BranchUser | null) {
  const params: unknown[] = [];
  const where: string[] = [];
  const add = (v: unknown) => { params.push(v); return `$${params.length}`; };
  const qs = sp.get("q")?.trim();
  if (qs && r.search.length) {
    const p = add(`%${qs}%`);
    const cfSearch = isCustomEntity(r.key)
      ? ` OR EXISTS (SELECT 1 FROM custom_field_values cfv JOIN custom_field_defs cfd ON cfd.id=cfv.field_id WHERE cfv.entity='${r.key}' AND cfv.entity_id=t.id AND cfd.is_active AND cfv.value_text ILIKE ${p})`
      : "";
    where.push("(" + r.search.map((c) => `t.${qi(c)}::text ILIKE ${p}`).join(" OR ") + cfSearch + ")");
  }
  for (const [k, v] of sp.entries()) {
    if (!k.startsWith("f.") || v === "") continue;
    const key = k.slice(2);
    const f = r.fields.find((x) => x.k === key);
    if (!f) continue;
    if (v === "__null") where.push(`t.${qi(col(key))} IS NULL`);
    else where.push(`t.${qi(col(key))}::text = ${add(v)}`);
  }
  const from = sp.get("from"), to = sp.get("to");
  const dateField = r.fields.find((f) => f.t === "date" && f.list) ?? null;
  if (dateField && from) where.push(`t.${qi(col(dateField.k))} >= ${add(from)}`);
  if (dateField && to) where.push(`t.${qi(col(dateField.k))} <= ${add(to)}`);
  const sortReq = sp.get("sort");
  const allowedSort = new Set(["id", "created_at", ...r.fields.map((f) => col(f.k))]);
  const sortCol = sortReq && allowedSort.has(toSnake(sortReq)) ? toSnake(sortReq) : r.sort ?? "id";
  const dir = sp.get("dir") === "asc" ? "ASC" : sp.get("dir") === "desc" ? "DESC" : (r.sort && r.sort.includes("date") ? "ASC" : "DESC");
  const pageSize = Math.min(Math.max(parseInt(sp.get("pageSize") ?? "25", 10) || 25, 1), 5000);
  const page = Math.max(parseInt(sp.get("page") ?? "1", 10) || 1, 1);
  const bw = branchWhere(r, user, add);
  if (bw) where.push(bw);
  const w = where.length ? "WHERE " + where.join(" AND ") : "";
  const total = await q1(`SELECT COUNT(*) AS n FROM ${r.table} t ${w}`, params);
  const rows = await q(
    `SELECT ${selectCols(r)} FROM ${r.table} t ${w} ORDER BY t.${qi(sortCol)} ${dir} NULLS LAST, t.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
  if (isCustomEntity(r.key)) await attachCustomValues(rows, r.key);
  return { rows, total: num(total.n), page, pageSize, refs: await resolveRefs(r, rows) };
}

export async function optionRows(r: R, qs: string, ids: number[] | null, user?: BranchUser | null) {
  const params: unknown[] = [];
  const where: string[] = [];
  const add = (v: unknown) => { params.push(v); return `$${params.length}`; };
  if (ids?.length) { params.push(ids); where.push(`t.id = ANY($1)`); }
  else if (qs) { params.push(`%${qs}%`); where.push("(" + [...new Set([...r.search, ...r.label])].map((c) => `t.${qi(c)}::text ILIKE $1`).join(" OR ") + ")"); }
  if (r.table === "users") where.push("t.is_active");
  // The branch picker itself: a branch-bound user only ever sees their
  // own branch (never HQ / other branches) in any form dropdown.
  if (r.key === "branches") { const sb = user ? scopedBranchId(user) : null; if (sb != null) where.push(`t.id = ${add(sb)}`); }
  const bw = branchWhere(r, user, add);
  if (bw) where.push(bw);
  const w = where.length ? "WHERE " + where.join(" AND ") : "";
  return q(`SELECT t.id, ${labelExpr(r)} AS label FROM ${r.table} t ${w} ORDER BY label LIMIT 50`, params);
}

export async function getRow(r: R, id: number, c: Db = pool as unknown as Db, user?: BranchUser | null) {
  const row = await q1(`SELECT ${selectCols(r, true)} FROM ${r.table} t WHERE t.id=$1`, [id], c);
  if (!row) throw new ApiError(404, "Record not found");
  if (user && r.branch) assertCanSeeBranch(user, row.branchId, r.branch);
  if (user && r.key === "branches") { const sb = scopedBranchId(user); if (sb != null && row.id !== sb) throw new ApiError(403, "This branch belongs to another branch scope", "branch_forbidden"); }
  if (user && r.key === "users" && row.branchId != null) { const sb = scopedBranchId(user); if (sb != null && row.branchId !== sb) throw new ApiError(403, "This user belongs to another branch", "branch_forbidden"); }
  decryptRow(r, row);
  if (isCustomEntity(r.key)) await attachCustomValues([row], r.key, c);
  return { row, refs: await resolveRefs(r, [row], c) };
}

const summary = (r: R, row: any) => `${r.singular[0]} #${row.number ?? row.code ?? row.id}`;

async function validateBranchValue(c: Db, branchId: unknown) {
  if (branchId == null || branchId === "") return null;
  const b = await branchById(c, Number(branchId));
  if (!b || !b.isActive) throw bad("Invalid branch");
  return b.id as number;
}

export async function createRow(r: R, data: any, user: BranchUser, ip?: string) {
  if (r.allow?.create === false) throw new ApiError(405, "Creation is not allowed for this resource");
  return tx(async (c) => {
    const clean = sanitize(r, data, "create", user.id);
    if (r.number) clean[col(r.number.field)] = await nextNumber(c, r.number.prefix);
    if (r.branch) {
      clean.branch_id = stampBranch(user, clean.branch_id ?? null);
      if (clean.branch_id != null) clean.branch_id = await validateBranchValue(c, clean.branch_id);
    }
    const hook = HOOKS[r.key];
    if (hook?.before) await hook.before(clean, { mode: "create", user, c });
    const keys = Object.keys(clean);
    const row = await q1(
      `INSERT INTO ${r.table} (${keys.map(qi).join(",")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
      keys.map((k) => clean[k]), c);
    if (isCustomEntity(r.key) && data?.custom) await saveCustomValues(c, r.key, row.id, data.custom, "create");
    else if (isCustomEntity(r.key)) await saveCustomValues(c, r.key, row.id, {}, "create");
    const full = (await getRow(r, row.id, c)).row;
    if (hook?.after) await hook.after(full, { mode: "create", user, c });
    await audit(user, "create", r.key, row.id, summary(r, full), undefined, c, ip);
    return (await getRow(r, row.id, c)).row;
  });
}

export async function updateRow(r: R, id: number, data: any, user: BranchUser, ip?: string) {
  if (r.allow?.update === false) throw new ApiError(405, "Editing is not allowed for this resource");
  return tx(async (c) => {
    const old = (await getRow(r, id, c)).row;
    if (r.branch) assertCanSeeBranch(user, old.branchId, r.branch);
    const hook = HOOKS[r.key];
    const lockMsg = hook?.lock?.(old, "update");
    if (lockMsg) throw new ApiError(409, lockMsg, "locked");
    const clean = sanitize(r, data, "update", user.id);
    if (r.branch && clean.branch_id !== undefined) {
      clean.branch_id = stampBranch(user, clean.branch_id);
      if (clean.branch_id != null) clean.branch_id = await validateBranchValue(c, clean.branch_id);
    }
    if (hook?.before) await hook.before(clean, { mode: "update", user, old, c });
    const keys = Object.keys(clean);
    if (keys.length) await c.query(`UPDATE ${r.table} SET ${keys.map((k, i) => `${qi(k)}=$${i + 1}`).join(",")} WHERE id=$${keys.length + 1}`, [...keys.map((k) => clean[k]), id]);
    if (isCustomEntity(r.key) && data?.custom) await saveCustomValues(c, r.key, id, data.custom, "update");
    const now = (await getRow(r, id, c)).row;
    if (hook?.after) await hook.after(now, { mode: "update", user, old, c });
    const changes: Record<string, unknown> = {};
    for (const f of r.fields) {
      if (f.enc) continue;
      if (JSON.stringify(old[f.k]) !== JSON.stringify(now[f.k]) && clean[col(f.k)] !== undefined) changes[f.k] = { from: old[f.k], to: now[f.k] };
    }
    await audit(user, "update", r.key, id, summary(r, now), changes, c, ip);
    return (await getRow(r, id, c)).row;
  });
}

export async function deleteRow(r: R, id: number, user: BranchUser, ip?: string) {
  if (r.allow?.delete === false) throw new ApiError(405, "Deletion is not allowed for this resource");
  return tx(async (c) => {
    const old = (await getRow(r, id, c)).row;
    if (r.branch) assertCanSeeBranch(user, old.branchId, r.branch);
    const hook = HOOKS[r.key];
    const lockMsg = hook?.lock?.(old, "delete");
    if (lockMsg) throw new ApiError(409, lockMsg, "locked");
    if (isCustomEntity(r.key)) await deleteCustomValues(c, r.key, id);
    await c.query(`DELETE FROM ${r.table} WHERE id=$1`, [id]);
    if (hook?.afterDelete) await hook.afterDelete(old, c);
    await audit(user, "delete", r.key, id, summary(r, old), old, c, ip);
    return { ok: true };
  });
}

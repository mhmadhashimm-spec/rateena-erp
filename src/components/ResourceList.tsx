"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useApp } from "@/components/i18n";
import { RES, resPerm, type F } from "@/lib/resources";
import { CUSTOM_ENTITY_KEYS, cfKey, cfLabel, type CustomFieldDef } from "@/lib/customize";
import { Badge, call, Confirm, Empty, ErrorBox, exportRows, Loading, Modal, Progress, useDebounced, useRun } from "@/components/ui";
import { ResourceForm } from "@/components/FormFields";
import { Icon } from "@/components/icons";
import { NAV } from "@/lib/nav";

export function Cell({ f, row, refs }: { f: F; row: any; refs: Record<string, Record<string, string>> }) {
  const { money, n, dt, t, fxRate, aedRate, fxBasis, currency } = useApp();
  const v = f.k.startsWith("cf_") ? (row.customValues?.[f.k.slice(3)] ?? row.customValues?.[f.k] ?? null) : row[f.k];
  if (v == null || v === "") return <span className="text-muted">—</span>;
  switch (f.t) {
    case "money": {
      // Product prices are entered in their own currency — display the SDG
      // equivalent at today's board rate as the main price (original beside it).
      const pc = String(row.priceCurrency ?? "").toUpperCase();
      if (String(currency).toUpperCase() === "SDG" && (f.k === "salePrice" || f.k === "costPrice") && pc && pc !== "SDG") {
        const rate = fxBasis === "USD" ? fxRate : fxBasis === "AED" ? aedRate : pc === "USD" ? fxRate : pc === "AED" ? aedRate : 0;
        if (rate > 0)
          return <span className="num">{money(Number(v) * rate)} <span className="text-muted text-[11px]">({n(v, 2)} {pc})</span></span>;
      }
      return <span className="num">{money(v)}</span>;
    }
    case "number": return f.k === "progress" ? <Progress value={Number(v)} /> : <span className="num">{n(v, Number(v) % 1 ? 2 : 0)}</span>;
    case "date": case "datetime": return <span className="whitespace-nowrap tabular-nums">{dt(v)}</span>;
    case "select": return <Badge v={v} />;
    case "ref": return <span>{refs[f.k]?.[v] ?? v}</span>;
    case "ids": return <span>{(v as number[]).map((x) => refs[f.k]?.[x] ?? x).join("، ")}</span>;
    case "bool": return v ? <Icon name="Check" size={15} className="text-ok" /> : <span className="text-muted">—</span>;
    default: return <span className={f.k === "number" || f.k === "code" ? "font-semibold tabular-nums" : ""} dir={f.t === "email" || f.t === "tel" ? "ltr" : undefined}>{String(v).length > 70 ? String(v).slice(0, 70) + "…" : String(v)}{f.t === "text" && false ? t("", "") : ""}</span>;
  }
}

export function ResourceList({ resource, fixed, initialFilters, compact, title, extra, onChanged, pageSize = 25 }: {
  resource: string; fixed?: Record<string, any>; initialFilters?: Record<string, string>; compact?: boolean; title?: ReactNode; extra?: ReactNode; onChanged?: () => void; pageSize?: number;
}) {
  const r = RES[resource];
  const { t, l, w, can, lang } = useApp();
  const router = useRouter();
  const { run } = useRun();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [filters, setFilters] = useState<Record<string, string>>(initialFilters ?? {});
  const [sort, setSort] = useState<{ k: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<{ row?: any } | null>(null);
  const [del, setDel] = useState<any>(null);
  const [tick, setTick] = useState(0);
  const [cfDefs, setCfDefs] = useState<CustomFieldDef[]>([]);
  useEffect(() => {
    if (!(CUSTOM_ENTITY_KEYS as readonly string[]).includes(resource)) return;
    call(`/api/custom-fields?entity=${resource}`).then((d) => setCfDefs((d.defs ?? []).filter((x: CustomFieldDef) => x.showInList))).catch(() => {});
  }, [resource]);
  const cols = useMemo(() => [
    ...r.fields.filter((f) => f.list && !(fixed && f.k in fixed)),
    ...cfDefs.map((d): F => ({ k: cfKey(d.id), l: cfLabel(d), t: d.type === "textarea" ? "text" : d.type, opts: d.options, list: true })),
  ], [r, fixed, cfDefs]);
  const navItem = NAV.flatMap((g) => g.items).find((i) => i.href === `/r/${resource}`);
  const filterFields = r.fields.filter((f) => f.filter && f.opts && !(fixed && f.k in fixed));
  const url = useMemo(() => {
    const sp = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (dq) sp.set("q", dq);
    for (const [k, v] of Object.entries({ ...filters, ...(fixed ?? {}) })) if (v !== "" && v != null) sp.set(`f.${k}`, String(v));
    if (sort) { sp.set("sort", sort.k); sp.set("dir", sort.dir); }
    return `/api/r/${resource}?${sp}`;
  }, [resource, page, dq, filters, fixed, sort, pageSize]);
  useEffect(() => { setPage(1); }, [dq, filters, sort]);
  useEffect(() => {
    let alive = true; setLoading(true);
    call(url).then((d) => { if (alive) { setData(d); setErr(null); } }).catch((e) => alive && setErr(e.message)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [url, tick]);
  const reload = () => { setTick((x) => x + 1); onChanged?.(); };
  const canCreate = can(resPerm(r, "create")) && r.allow?.create !== false;
  const canUpdate = can(resPerm(r, "update")) && r.allow?.update !== false;
  const canDelete = can(resPerm(r, "delete")) && r.allow?.delete !== false;
  const hasDetail = r.detail && r.detail !== "none";
  const open = (row: any) => { if (hasDetail) router.push(`/r/${resource}/${row.id}`); else if (canUpdate) setEdit({ row }); };

  const doExport = async (kind: "csv" | "xls") => {
    const sp = new URLSearchParams({ pageSize: "5000", export: "1" });
    if (dq) sp.set("q", dq);
    for (const [k, v] of Object.entries({ ...filters, ...(fixed ?? {}) })) if (v) sp.set(`f.${k}`, String(v));
    const d = await run(() => call(`/api/r/${resource}?${sp}`));
    if (!d) return;
    const text = (f: F, row: any) => { const v = f.k.startsWith("cf_") ? (row.customValues?.[f.k.slice(3)] ?? row.customValues?.[f.k] ?? "") : row[f.k]; if (v == null) return ""; if (f.t === "ref") return d.refs[f.k]?.[v] ?? v; if (f.t === "select") return v; return v; };
    exportRows(r.key, kind, cols.map((f) => l(f.l)), d.rows.map((row: any) => cols.map((f) => text(f, row))), lang === "ar");
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;
  return (
    <div className={compact ? "" : "card anim-up"}>
      <div className={`flex flex-wrap items-center gap-2 ${compact ? "mb-3" : "p-3 border-b border-line"}`}>
        {title && <div className="font-bold text-[15px] me-2">{title}</div>}
        <div className="relative flex-1 min-w-44 max-w-sm">
          <input className="inp ps-9" placeholder={t("Search…", "بحث…")} value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"><Icon name="Search" size={17} /></span>
        </div>
        {filterFields.map((f) => (
          <select key={f.k} className="inp w-auto max-w-44" value={filters[f.k] ?? ""} onChange={(e) => setFilters((s) => ({ ...s, [f.k]: e.target.value }))}>
            <option value="">{l(f.l)}: {t("All", "الكل")}</option>
            {f.opts!.map((o) => <option key={o} value={o}>{w(o)}</option>)}
          </select>
        ))}
        <div className="ms-auto flex items-center gap-2">
          {extra}
          {!compact && can(resPerm(r, "export")) && <>
            <button className="btn btn-sm" onClick={() => doExport("xls")}><Icon name="Download" size={15} />Excel</button>
            <button className="btn btn-sm" onClick={() => doExport("csv")}><Icon name="Download" size={15} />CSV</button>
          </>}
          {canCreate && <button className="btn btn-primary btn-sm" onClick={() => setEdit({})}><Icon name="Plus" size={15} />{t("New", "جديد")}</button>}
        </div>
      </div>
      {err ? <ErrorBox msg={err} retry={reload} /> : loading && !data ? <Loading /> : !data?.rows.length ? <Empty /> : (
        <div className={`overflow-x-auto ${loading ? "opacity-60" : ""} transition-opacity`}>
          <table className="tbl">
            <thead><tr>
              {cols.map((f) => (
                <th key={f.k} className={`${f.t === "money" || f.t === "number" || f.t === "date" || f.t === "datetime" ? "num " : ""}${f.k.startsWith("cf_") ? "" : "cursor-pointer select-none hover:text-txt"}`} onClick={f.k.startsWith("cf_") ? undefined : () => setSort((s) => (s?.k === f.k ? { k: f.k, dir: s.dir === "asc" ? "desc" : "asc" } : { k: f.k, dir: "asc" }))}>
                  {l(f.l)} {sort?.k === f.k && (sort.dir === "asc" ? "▲" : "▼")}
                </th>
              ))}
              {(canUpdate || canDelete) && <th className="w-20" />}
            </tr></thead>
            <tbody>
              {data.rows.map((row: any) => (
                <tr key={row.id} className={hasDetail || canUpdate ? "clickable" : ""} onClick={() => open(row)}>
                  {cols.map((f, ci) => <td key={f.k} className={f.t === "money" || f.t === "number" || f.t === "date" || f.t === "datetime" ? "num" : ""}>{ci === 0 && navItem && (f.t === "text" || f.t === "ref") ? <span className="record-cell"><span className="record-icon"><Icon name={navItem.icon} size={17} /></span><Cell f={f} row={row} refs={data.refs} /></span> : <Cell f={f} row={row} refs={data.refs} />}</td>)}
                  {(canUpdate || canDelete) && (
                    <td onClick={(e) => e.stopPropagation()} className="whitespace-nowrap text-end">
                      {canUpdate && <button className="btn btn-sm btn-icon" title={t("Edit", "تعديل")} onClick={() => setEdit({ row })}><Icon name="Pencil" size={16} /></button>}
                      {canDelete && <button className="btn btn-sm btn-icon text-bad" title={t("Delete", "حذف")} onClick={() => setDel(row)}><Icon name="Trash2" size={16} /></button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.total > pageSize && (
        <div className="flex items-center justify-between p-3 border-t border-line text-[13px] text-muted">
          <span>{data.total} {t("records", "سجل")}</span>
          <div className="flex items-center gap-2">
            <button className="btn btn-sm btn-icon" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label={t("Previous", "السابق")}><Icon name={lang === "ar" ? "ChevronRight" : "ChevronLeft"} size={16} /></button>
            <span className="tabular-nums">{page} / {pages}</span>
            <button className="btn btn-sm btn-icon" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label={t("Next", "التالي")}><Icon name={lang === "ar" ? "ChevronLeft" : "ChevronRight"} size={16} /></button>
          </div>
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} wide title={`${edit?.row ? t("Edit", "تعديل") : t("New", "جديد")} — ${l(r.singular)}`}>
        {edit && <ResourceForm resource={resource} row={edit.row} defaults={fixed} onCancel={() => setEdit(null)} onSaved={(row) => { setEdit(null); reload(); if (!edit.row && hasDetail && !compact) router.push(`/r/${resource}/${row.id}`); }} />}
      </Modal>
      <Confirm open={!!del} text={t("Delete this record permanently?", "هل تريد حذف هذا السجل نهائياً؟")} onNo={() => setDel(null)}
        onYes={async () => { const id = del.id; setDel(null); if (await run(() => call(`/api/r/${resource}/${id}`, "DELETE"), t("Deleted", "تم الحذف"))) reload(); }} />
    </div>
  );
}

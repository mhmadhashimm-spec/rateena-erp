"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/components/i18n";
import { Badge, call, Confirm, Empty, ErrorBox, exportRows, Field, Loading, Modal, PageHeader, Tabs, useFetch, useRun } from "@/components/ui";
import { Icon } from "@/components/icons";
import { RES, RESOURCES } from "@/lib/resources";
import {
  CUSTOM_ENTITY_KEYS, CF_TYPES, CF_TYPE_LABELS, REPORT_OPS, REPORT_EXCLUDED, cfLabel,
  type CustomFieldDef, type CustomReportConfig,
} from "@/lib/customize";

const cellText = (v: any, kind?: string) => {
  if (v == null || v === "") return "—";
  if (kind === "date") return String(v).slice(0, 10);
  if (typeof v === "object") return String(v).slice(0, 10);
  return String(v);
};

export function ReportResultView({ data, chart }: { data: any; chart?: string }) {
  const { t, l, n } = useApp();
  if (!data) return <Empty />;
  const cols: any[] = data.columns ?? [];
  const rows: any[] = data.rows ?? [];
  const grouped = cols[0]?.key === "__group";
  const fmt = (v: any, kind?: string) => kind === "number" || kind === "money" ? (v == null ? "—" : n(Number(v), Number(v) % 1 ? 2 : 0)) : cellText(v, kind);
  return (
    <div>
      {chart === "bar" && grouped && rows.length > 0 && (
        <div className="space-y-1.5 mb-5">
          {[...rows].slice(0, 30).map((r: any, i: number) => {
            const max = Math.max(...rows.map((x: any) => Math.abs(Number(x.__value) || 0)), 1);
            const pct = Math.round((Math.abs(Number(r.__value) || 0) / max) * 100);
            return (
              <div key={i} className="flex items-center gap-2 text-[12px]">
                <span className="w-36 shrink-0 truncate" title={String(r.__group)}>{cellText(r.__group)}</span>
                <span className="flex-1 h-4 rounded bg-line/40 overflow-hidden"><span className="block h-full bg-sun" style={{ width: `${Math.max(pct, 1)}%` }} /></span>
                <span className="num w-28 text-end shrink-0">{fmt(r.__value, "number")}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr>{cols.map((c: any) => <th key={c.key} className={c.kind === "number" || c.kind === "money" ? "num" : ""}>{l(c.label)}</th>)}</tr></thead>
          <tbody>
            {rows.map((r: any, i: number) => (
              <tr key={i}>{cols.map((c: any) => <td key={c.key} className={c.kind === "number" || c.kind === "money" ? "num" : ""}>{fmt(r[c.key], c.kind)}</td>)}</tr>
            ))}
          </tbody>
          {data.totals && Object.keys(data.totals).length > 0 && (
            <tfoot><tr className="font-bold">{cols.map((c: any) => <td key={c.key} className={c.kind === "number" || c.kind === "money" ? "num" : ""}>{data.totals[c.key] != null ? fmt(data.totals[c.key], "number") : ""}</td>)}</tr></tfoot>
          )}
        </table>
      </div>
      <div className="text-muted text-[12px] mt-2">{rows.length} {t("records", "سجل")}{data.truncated ? ` — ${t("showing first 2000", "عرض أول 2000")}` : ""}</div>
    </div>
  );
}

// ---------------- Custom fields tab ----------------
function FieldsTab() {
  const { t, l, can } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch("/api/custom-fields?all=1");
  const [entityFilter, setEntityFilter] = useState("");
  const [ed, setEd] = useState<any>(null);
  const [del, setDel] = useState<number | null>(null);
  const canUpdate = can("admin.update"), canDelete = can("admin.delete");
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const defs: any[] = (data?.defs ?? []).filter((d: any) => !entityFilter || d.entity === entityFilter);
  const blank = () => ({ entity: "customers", labelAr: "", labelEn: "", type: "text", optionsText: "", required: false, showInList: false, isActive: true, sort: 0 });
  const openEdit = (d: any) => setEd({ ...d, optionsText: (d.options ?? []).join("\n") });
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <p className="text-muted text-[13px] flex-1 min-w-56">{t("Add extra fields (text, number, date, choices, yes/no) to any record type — they appear in its forms and lists immediately, with no programming.", "أضف حقولًا إضافية (نص، رقم، تاريخ، اختيارات، نعم/لا) لأي نوع سجل — تظهر في نماذجه وقوائمه فورًا وبدون برمجة.")}</p>
        <select className="inp w-auto max-w-52" value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)}>
          <option value="">{t("All record types", "كل أنواع السجلات")}</option>
          {CUSTOM_ENTITY_KEYS.map((k) => <option key={k} value={k}>{l(RES[k].title)}</option>)}
        </select>
        {canUpdate && <button className="btn btn-primary btn-sm" onClick={() => setEd(blank())}><Icon name="Plus" size={15} />{t("New field", "حقل جديد")}</button>}
      </div>
      {!defs.length ? <div className="card"><Empty text={t("No custom fields yet", "لا توجد حقول مخصصة بعد")} /></div> : (
        <div className="card overflow-x-auto"><table className="tbl">
          <thead><tr><th>{t("Field", "الحقل")}</th><th>{t("Record type", "نوع السجل")}</th><th>{t("Type", "النوع")}</th><th>{t("Required", "إلزامي")}</th><th>{t("In list", "في القائمة")}</th><th>{t("Active", "نشط")}</th>{(canUpdate || canDelete) && <th className="w-20" />}</tr></thead>
          <tbody>{defs.map((d: any) => (
            <tr key={d.id}>
              <td className="font-semibold">{l(cfLabel(d))}</td><td>{l(RES[d.entity]?.title ?? [d.entity, d.entity])}</td>
              <td>{l(CF_TYPE_LABELS[d.type as keyof typeof CF_TYPE_LABELS] ?? [d.type, d.type])}</td>
              <td>{d.required ? <Icon name="Check" size={15} className="text-ok" /> : "—"}</td>
              <td>{d.showInList ? <Icon name="Check" size={15} className="text-ok" /> : "—"}</td>
              <td><Badge v={d.isActive ? "active" : "inactive"} /></td>
              {(canUpdate || canDelete) && <td className="whitespace-nowrap text-end">
                {canUpdate && <button className="btn btn-sm btn-icon" onClick={() => openEdit(d)}><Icon name="Pencil" size={15} /></button>}
                {canDelete && <button className="btn btn-sm btn-icon text-bad" onClick={() => setDel(d.id)}><Icon name="Trash2" size={15} /></button>}
              </td>}
            </tr>))}
          </tbody>
        </table></div>
      )}
      <Modal open={!!ed} onClose={() => setEd(null)} wide title={ed?.id ? t("Edit field", "تعديل حقل") : t("New custom field", "حقل مخصص جديد")}
        footer={<><button className="btn" onClick={() => setEd(null)}>{t("Cancel", "إلغاء")}</button>
          <button className="btn btn-primary" disabled={busy} onClick={async () => {
            const body = { ...ed, options: String(ed.optionsText ?? "").split("\n").map((x: string) => x.trim()).filter(Boolean) };
            delete body.optionsText;
            if (await run(() => ed.id ? call("/api/custom-fields", "PATCH", body) : call("/api/custom-fields", "POST", body), t("Saved", "تم الحفظ"))) { setEd(null); reload(); }
          }}>{busy ? <span className="spinner" /> : t("Save", "حفظ")}</button></>}>
        {ed && <div className="grid sm:grid-cols-2 gap-3.5">
          <Field label={t("Record type", "نوع السجل")} req><select className="inp" disabled={!!ed.id} value={ed.entity} onChange={(e) => setEd({ ...ed, entity: e.target.value })}>
            {CUSTOM_ENTITY_KEYS.map((k) => <option key={k} value={k}>{l(RES[k].title)}</option>)}</select></Field>
          <Field label={t("Type", "النوع")} req><select className="inp" value={ed.type} onChange={(e) => setEd({ ...ed, type: e.target.value })}>
            {CF_TYPES.map((x) => <option key={x} value={x}>{l(CF_TYPE_LABELS[x])}</option>)}</select></Field>
          <Field label={t("Label (Arabic)", "التسمية (عربي)")} req><input className="inp" value={ed.labelAr} onChange={(e) => setEd({ ...ed, labelAr: e.target.value })} /></Field>
          <Field label={t("Label (English)", "التسمية (إنجليزي)")}><input className="inp" value={ed.labelEn} onChange={(e) => setEd({ ...ed, labelEn: e.target.value })} /></Field>
          {ed.type === "select" && <div className="sm:col-span-2"><Field label={t("Options (one per line)", "الخيارات (كل خيار في سطر)")} req><textarea className="inp" rows={4} value={ed.optionsText} onChange={(e) => setEd({ ...ed, optionsText: e.target.value })} /></Field></div>}
          <div className="flex flex-wrap gap-5 items-center sm:col-span-2">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" checked={!!ed.required} onChange={(e) => setEd({ ...ed, required: e.target.checked })} />{t("Required", "إلزامي")}</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" checked={!!ed.showInList} onChange={(e) => setEd({ ...ed, showInList: e.target.checked })} />{t("Show as list column", "إظهار كعمود في القائمة")}</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" checked={ed.isActive !== false} onChange={(e) => setEd({ ...ed, isActive: e.target.checked })} />{t("Active", "نشط")}</label>
            <label className="flex items-center gap-2 text-sm">{t("Order", "الترتيب")}<input className="inp w-20" type="number" value={ed.sort ?? 0} onChange={(e) => setEd({ ...ed, sort: Number(e.target.value) })} /></label>
          </div>
        </div>}
      </Modal>
      <Confirm open={del != null} text={t("Delete this field and all its values?", "حذف هذا الحقل وكل قيمه؟")} onNo={() => setDel(null)}
        onYes={async () => { const id = del; setDel(null); if (await run(() => call("/api/custom-fields", "DELETE", { id }), t("Deleted", "تم الحذف"))) reload(); }} />
    </div>
  );
}

// ---------------- Custom reports tab ----------------
const reportEntities = () => RESOURCES.filter((r) => !REPORT_EXCLUDED.has(r.key));
function BuilderModal({ ed, setEd, defs, onClose, onSaved }: { ed: any; setEd: (x: any) => void; defs: CustomFieldDef[]; onClose: () => void; onSaved: () => void }) {
  const { t, l, can } = useApp();
  const { run, busy } = useRun();
  const [preview, setPreview] = useState<any>(null);
  const [previewErr, setPreviewErr] = useState("");
  const entity = ed.entity;
  const stdFields = (RES[entity]?.fields ?? []).filter((f) => !f.enc && f.t !== "ids" && f.t !== "datetime");
  const cfFields = defs.filter((d) => d.entity === entity && d.isActive);
  const allCols: { key: string; label: [string, string]; kind: string }[] = [
    ...stdFields.map((f) => ({ key: f.k, label: f.l, kind: f.t })),
    ...cfFields.map((d) => ({ key: `cf_${d.id}`, label: cfLabel(d), kind: d.type })),
  ];
  const numericCols = allCols.filter((c) => ["number", "money"].includes(c.kind));
  const cfg: CustomReportConfig = ed.config;
  const setCfg = (patch: Partial<CustomReportConfig>) => setEd({ ...ed, config: { ...cfg, ...patch } });
  const normalize = (): CustomReportConfig => ({
    columns: cfg.columns,
    filters: (cfg.filters ?? []).filter((f) => f.field).map((f) => f.op === "between" ? f : { ...f, value2: undefined }),
    groupBy: cfg.groupBy || undefined,
    aggregate: cfg.groupBy ? (cfg.aggregate!.fn === "count" ? { fn: "count" } : cfg.aggregate) : undefined,
    chart: cfg.chart === "bar" && cfg.groupBy ? "bar" : "table",
  });
  const doPreview = async () => {
    setPreviewErr("");
    try { setPreview(await call("/api/custom-reports/run", "POST", { entity, config: normalize() })); }
    catch (e: any) { setPreview(null); setPreviewErr(e.message); }
  };
  const toggleCol = (k: string) => setCfg({ columns: cfg.columns.includes(k) ? cfg.columns.filter((x) => x !== k) : [...cfg.columns, k] });
  const canUpdate = can("admin.update");
  return (
    <Modal open onClose={onClose} wide="xl" title={ed.id ? t("Edit report", "تعديل تقرير") : t("New custom report", "تقرير مخصص جديد")}
      footer={<><button className="btn" onClick={onClose}>{t("Cancel", "إلغاء")}</button>
        <button className="btn btn-sm" disabled={busy || !canUpdate} onClick={doPreview}><Icon name="Eye" size={15} />{t("Preview", "معاينة")}</button>
        <button className="btn btn-primary" disabled={busy || !canUpdate} onClick={async () => {
          const body = { ...ed, config: normalize() };
          if (await run(() => ed.id ? call("/api/custom-reports", "PATCH", body) : call("/api/custom-reports", "POST", body), t("Saved", "تم الحفظ"))) { onClose(); onSaved(); }
        }}>{busy ? <span className="spinner" /> : t("Save report", "حفظ التقرير")}</button></>}>
      <div className="grid sm:grid-cols-2 gap-3.5 mb-4">
        <Field label={t("Name (Arabic)", "الاسم (عربي)")} req><input className="inp" value={ed.nameAr} onChange={(e) => setEd({ ...ed, nameAr: e.target.value })} /></Field>
        <Field label={t("Name (English)", "الاسم (إنجليزي)")}><input className="inp" value={ed.nameEn} onChange={(e) => setEd({ ...ed, nameEn: e.target.value })} /></Field>
        <Field label={t("Records", "السجلات")} req><select className="inp" value={entity} onChange={(e) => setEd({ ...ed, entity: e.target.value, config: { columns: [], filters: [], groupBy: undefined, aggregate: { fn: "count", field: "" }, chart: "table" } })}>
          {reportEntities().map((r) => <option key={r.key} value={r.key}>{l(r.title)}</option>)}</select></Field>
        <div className="flex items-end gap-5 pb-1">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" checked={ed.shared !== false} onChange={(e) => setEd({ ...ed, shared: e.target.checked })} />{t("Visible to all report users", "ظاهر لكل مستخدمي التقارير")}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" checked={ed.isActive !== false} onChange={(e) => setEd({ ...ed, isActive: e.target.checked })} />{t("Active", "نشط")}</label>
        </div>
      </div>
      <div className="font-bold mb-2 text-[14px]">{t("Columns", "الأعمدة")} <span className="text-muted font-normal text-[12px]">({cfg.columns.length})</span></div>
      <div className="flex flex-wrap gap-1.5 mb-5 max-h-36 overflow-auto">
        {allCols.map((c) => (
          <button key={c.key} type="button" onClick={() => toggleCol(c.key)} className={`badge ${cfg.columns.includes(c.key) ? "b-amber" : "border border-line text-muted"}`}>{cfg.columns.includes(c.key) ? "✓ " : ""}{l(c.label)}</button>
        ))}
        {!allCols.length && <span className="text-muted text-sm">—</span>}
      </div>
      <div className="font-bold mb-2 text-[14px]">{t("Filters", "الفلاتر")}</div>
      <div className="space-y-2 mb-3">
        {(cfg.filters ?? []).map((f, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-40"><label className="label">{t("Field", "الحقل")}</label><select className="inp" value={f.field} onChange={(e) => { const a = [...(cfg.filters ?? [])]; a[i] = { ...a[i], field: e.target.value }; setCfg({ filters: a }); }}>
              <option value="">—</option>{allCols.map((c) => <option key={c.key} value={c.key}>{l(c.label)}</option>)}</select></div>
            <div className="w-36"><label className="label">{t("Condition", "الشرط")}</label><select className="inp" value={f.op} onChange={(e) => { const a = [...(cfg.filters ?? [])]; a[i] = { ...a[i], op: e.target.value }; setCfg({ filters: a }); }}>
              {REPORT_OPS.map((o) => <option key={o.key} value={o.key}>{l(o.label)}</option>)}</select></div>
            {!["empty", "notempty"].includes(f.op) && <div className="flex-1 min-w-32"><label className="label">{t("Value", "القيمة")}</label><input className="inp" value={f.value ?? ""} onChange={(e) => { const a = [...(cfg.filters ?? [])]; a[i] = { ...a[i], value: e.target.value }; setCfg({ filters: a }); }} /></div>}
            {f.op === "between" && <div className="flex-1 min-w-32"><label className="label">{t("To", "إلى")}</label><input className="inp" value={f.value2 ?? ""} onChange={(e) => { const a = [...(cfg.filters ?? [])]; a[i] = { ...a[i], value2: e.target.value }; setCfg({ filters: a }); }} /></div>}
            <button className="btn btn-icon text-bad" onClick={() => setCfg({ filters: (cfg.filters ?? []).filter((_, j) => j !== i) })}><Icon name="X" size={15} /></button>
          </div>
        ))}
        <button className="btn btn-sm" onClick={() => setCfg({ filters: [...(cfg.filters ?? []), { field: "", op: "eq", value: "" }] })}><Icon name="Plus" size={14} />{t("Add filter", "إضافة فلتر")}</button>
      </div>
      <div className="font-bold mb-2 text-[14px]">{t("Grouping & chart", "التجميع والرسم")}</div>
      <div className="grid sm:grid-cols-3 gap-3.5 mb-5">
        <Field label={t("Group by", "التجميع حسب")}><select className="inp" value={cfg.groupBy ?? ""} onChange={(e) => setCfg({ groupBy: e.target.value || undefined, aggregate: { fn: cfg.aggregate?.fn ?? "count", field: cfg.aggregate?.field ?? "" } })}>
          <option value="">— {t("none (list)", "بدون (قائمة)")} —</option>{allCols.map((c) => <option key={c.key} value={c.key}>{l(c.label)}</option>)}</select></Field>
        <Field label={t("Aggregate", "التجميع")}><select className="inp" disabled={!cfg.groupBy} value={cfg.aggregate?.fn ?? "count"} onChange={(e) => setCfg({ aggregate: { fn: e.target.value as any, field: cfg.aggregate?.field ?? "" } })}>
          <option value="count">{t("Count records", "عدد السجلات")}</option><option value="sum">{t("Sum", "المجموع")}</option><option value="avg">{t("Average", "المتوسط")}</option></select></Field>
        <Field label={t("Display", "العرض")}><select className="inp" value={cfg.chart ?? "table"} onChange={(e) => setCfg({ chart: e.target.value as any })}>
          <option value="table">{t("Table", "جدول")}</option><option value="bar" disabled={!cfg.groupBy}>{t("Bar chart", "رسم أعمدة")}</option></select></Field>
        {cfg.groupBy && cfg.aggregate?.fn !== "count" && (
          <Field label={t("Aggregate field", "حقل التجميع")} req><select className="inp" value={cfg.aggregate?.field ?? ""} onChange={(e) => setCfg({ aggregate: { fn: cfg.aggregate!.fn, field: e.target.value } })}>
            <option value="">—</option>{numericCols.map((c) => <option key={c.key} value={c.key}>{l(c.label)}</option>)}</select></Field>
        )}
      </div>
      {previewErr && <ErrorBox msg={previewErr} />}
      {preview && <div className="border-t border-line pt-4"><div className="font-bold mb-3 text-[14px]">{t("Preview", "معاينة")}</div><ReportResultView data={preview} chart={cfg.chart} /></div>}
    </Modal>
  );
}

function ReportsTab() {
  const { t, l, can } = useApp();
  const { run } = useRun();
  const { data, error, loading, reload } = useFetch("/api/custom-reports");
  const allDefs = useFetch("/api/custom-fields?all=1");
  const [ed, setEd] = useState<any>(null);
  const [del, setDel] = useState<number | null>(null);
  const canUpdate = can("admin.update"), canDelete = can("admin.delete");
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const reports: any[] = data?.reports ?? [];
  const blank = () => ({ nameAr: "", nameEn: "", entity: "invoices", shared: true, isActive: true, config: { columns: [], filters: [], groupBy: undefined, aggregate: { fn: "count", field: "" }, chart: "table" } });
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <p className="text-muted text-[13px] flex-1 min-w-56">{t("Build your own reports: pick records, columns and filters, optionally group and chart them. Saved reports appear in the Reports page for everyone you share them with.", "ابنِ تقاريرك الخاصة: اختر السجلات والأعمدة والفلاتر، وجمّعها وارسمها إن أردت. التقارير المحفوظة تظهر في صفحة التقارير لمن تشاركها معهم.")}</p>
        {canUpdate && <button className="btn btn-primary btn-sm" onClick={() => setEd(blank())}><Icon name="Plus" size={15} />{t("New report", "تقرير جديد")}</button>}
      </div>
      {!reports.length ? <div className="card"><Empty text={t("No custom reports yet", "لا توجد تقارير مخصصة بعد")} /></div> : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {reports.map((r: any) => (
            <div key={r.id} className="card card-pad anim-up">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0"><div className="font-bold truncate">{l([r.nameEn || r.nameAr, r.nameAr || r.nameEn])}</div>
                  <div className="text-muted text-[12px] mt-0.5">{l(RES[r.entity]?.title ?? [r.entity, r.entity])}{r.shared ? "" : ` · ${t("private", "خاص")}`}{r.isActive === false ? ` · ${t("inactive", "غير نشط")}` : ""}</div></div>
                <Link className="btn btn-sm" href={`/reports/custom-${r.id}`}><Icon name="Eye" size={14} />{t("Open", "فتح")}</Link>
              </div>
              {(canUpdate || canDelete) && <div className="flex gap-2 mt-3">
                {canUpdate && <button className="btn btn-sm" onClick={() => setEd({ ...r, config: { columns: [], filters: [], chart: "table", ...(r.config ?? {}) } })}><Icon name="Pencil" size={14} />{t("Edit", "تعديل")}</button>}
                {canDelete && <button className="btn btn-sm btn-danger" onClick={() => setDel(r.id)}><Icon name="Trash2" size={14} />{t("Delete", "حذف")}</button>}
              </div>}
            </div>
          ))}
        </div>
      )}
      {ed && <BuilderModal ed={ed} setEd={setEd} defs={allDefs.data?.defs ?? []} onClose={() => setEd(null)} onSaved={reload} />}
      <Confirm open={del != null} text={t("Delete this report?", "حذف هذا التقرير؟")} onNo={() => setDel(null)}
        onYes={async () => { const id = del; setDel(null); if (await run(() => call("/api/custom-reports", "DELETE", { id }), t("Deleted", "تم الحذف"))) reload(); }} />
    </div>
  );
}

// ---------------- Workflows tab (existing approval-flow editor, surfaced) ----------------
function WorkflowsTab() {
  const { t, money } = useApp();
  const { data, error, loading, reload } = useFetch("/api/workflow-flows");
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const flows: any[] = data?.rows ?? [];
  return (
    <div>
      <p className="text-muted text-[13px] mb-4 max-w-3xl">{t("Approval workflows are already customizable: for each operation type (purchase orders, expenses, quotes, leave, payroll…) define who approves — by role or a specific user — in sequence, from a minimum amount. The highest matching threshold applies.", "مسارات الموافقات قابلة للتخصيص أصلًا: لكل نوع عملية (أوامر شراء، مصروفات، عروض أسعار، إجازات، رواتب…) حدّد من يوافق — بالدور أو بمستخدم محدد — وبالتسلسل، من حد مبلغ أدنى. يُطبَّق الحد الأعلى المطابق.")}</p>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <span className="text-sm text-muted">{flows.length} {t("active workflow(s)", "مسار نشط/مسارات")}</span>
        <Link className="btn btn-primary btn-sm" href="/admin/workflows"><Icon name="Workflow" size={15} />{t("Open workflow editor", "فتح محرر المسارات")}</Link>
      </div>
      <div className="space-y-3">
        {flows.map((f: any) => (
          <div key={f.id} className="card card-pad flex flex-wrap items-center gap-3">
            <span className="font-bold">{f.name}</span><Badge v={f.entityType} tone="blue" />
            {!f.isActive && <Badge v="inactive" />}
            <span className="text-muted text-sm">≥ {money(f.minAmount)}</span>
            <span className="text-muted text-sm">{(f.steps ?? []).length} {t("step(s)", "خطوة")}</span>
          </div>
        ))}
        {!flows.length && <div className="card"><Empty /></div>}
      </div>
    </div>
  );
}

export function CustomizePage() {
  const { t, can } = useApp();
  const [tab, setTab] = useState("fields");
  const tabs = [
    { key: "fields", label: t("Custom fields", "حقول مخصصة") },
    { key: "reports", label: t("Custom reports", "تقارير مخصصة") },
    { key: "workflows", label: t("Approval workflows", "مسارات الموافقات") },
  ];
  return (
    <>
      <PageHeader title={t("Self-customization", "التخصيص الذاتي")} subtitle={t("Add fields, build reports and define approval workflows from the UI — no programming needed. Changes apply immediately.", "أضف حقولًا وابنِ تقارير وعرّف مسارات موافقات من الواجهة — دون برمجة. التغييرات تُطبَّق فورًا.")} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === "fields" && <FieldsTab />}
      {tab === "reports" && <ReportsTab />}
      {tab === "workflows" && <WorkflowsTab />}
      {!can("admin.update") && <p className="text-muted text-[12px] mt-4">{t("Only users with the Admin ▸ Update permission can create or edit customizations.", "المستخدمون بصلاحية الإدارة ▸ تحديث فقط يمكنهم إنشاء التخصيصات أو تعديلها.")}</p>}
    </>
  );
}

export function CustomReportView({ id }: { id: number }) {
  const { t, l, lang } = useApp();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const [rep, setRep] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await call("/api/custom-reports").catch(() => null);
        const found = (list?.reports ?? []).find((r: any) => r.id === id);
        if (alive && found) setRep(found);
        const res = await call("/api/custom-reports/run", "POST", { id });
        if (alive) setData(res);
      } catch (e: any) { if (alive) setErr(e.message); }
    })();
    return () => { alive = false; };
  }, [id]);
  const doExport = (kind: "csv" | "xls") => {
    if (!data) return;
    exportRows(`report-${id}`, kind, (data.columns ?? []).map((c: any) => l(c.label)), (data.rows ?? []).map((r: any) => (data.columns ?? []).map((c: any) => r[c.key] ?? "")), lang === "ar");
  };
  if (err) return <ErrorBox msg={err} />;
  if (!data) return <Loading />;
  return (
    <>
      <PageHeader title={rep ? l([rep.nameEn || rep.nameAr, rep.nameAr || rep.nameEn]) : t("Custom report", "تقرير مخصص")}
        subtitle={t("Computed live from operational data.", "يُحسب مباشرة من البيانات الفعلية.")}
        actions={<><button className="btn btn-sm" onClick={() => doExport("xls")}><Icon name="Download" size={14} />Excel</button><button className="btn btn-sm" onClick={() => doExport("csv")}><Icon name="Download" size={14} />CSV</button></>} />
      <div className="card card-pad anim-up"><ReportResultView data={data} chart={rep?.config?.chart} /></div>
    </>
  );
}

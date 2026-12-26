"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { RES } from "@/lib/resources";
import { act, Badge, call, Confirm, Empty, ErrorBox, Loading, Modal, PageHeader, Progress, Stat, Tabs, useFetch, useRun } from "@/components/ui";
import { Cell, ResourceList } from "@/components/ResourceList";
import { RefSelect, ResourceForm } from "@/components/FormFields";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { History } from "@/components/GenericDetail";
import { StockMoveModal } from "@/components/modals";
import { HBars } from "@/components/charts";

const STATUSES = RES.projects.fields.find((f) => f.k === "status")!.opts!;

export function ProjectDetail({ id }: { id: number }) {
  const { t, l, w, can, money, n } = useApp();
  const router = useRouter();
  const { run, busy } = useRun();
  const p = useFetch(`/api/r/projects/${id}`);
  const s = useFetch(`/api/project-summary/${id}`);
  const [tab, setTab] = useState("overview");
  const [edit, setEdit] = useState(false);
  const [modal, setModal] = useState<any>(null);
  const [design, setDesign] = useState<any>(null);
  const [panelId, setPanelId] = useState<number | null>(null);
  const [markup, setMarkup] = useState("15");
  const [delBom, setDelBom] = useState<number | null>(null);
  if (p.error) return <ErrorBox msg={p.error} retry={p.reload} />;
  if (!p.data || !s.data) return <Loading />;
  const row = p.data.row, sum = s.data, fin = sum.financial;
  const refresh = () => { p.reload(); s.reload(); };
  const canU = can("projects.update");
  const setStatus = async (status: string) => { if (await run(() => call(`/api/r/projects/${id}`, "PATCH", { status }), t("Status updated", "تم تحديث الحالة"))) refresh(); };
  const calc = async (apply: boolean) => {
    const x = await run(() => act("project.design", { projectId: id, apply, generateBom: apply, panelProductId: panelId }), apply ? t("Design applied & BOM generated", "تم اعتماد التصميم وإنشاء قائمة المواد") : undefined);
    if (x) { setDesign(x); if (apply) refresh(); }
  };
  const tabs = [
    { key: "overview", label: t("Overview", "نظرة عامة") }, { key: "design", label: t("Energy & design", "الطاقة والتصميم") }, { key: "bom", label: t("Bill of materials", "قائمة المواد") },
    { key: "tasks", label: t("Schedule & tasks", "الجدول والمهام") }, { key: "team", label: t("Team", "الفريق") }, { key: "visits", label: t("Field visits", "الزيارات الميدانية") },
    { key: "materials", label: t("Material issued", "المواد المصروفة") }, { key: "finance", label: t("Profitability", "الربحية") },
    { key: "docs", label: t("Documents & photos", "المستندات والصور") }, { key: "history", label: t("History", "السجل") },
  ];
  const maps = row.latitude && row.longitude ? `https://www.google.com/maps?q=${row.latitude},${row.longitude}` : row.address ? `https://www.google.com/maps/search/${encodeURIComponent(row.address + " " + (row.city ?? ""))}` : null;
  return (
    <>
      <PageHeader
        back={<Link href="/r/projects" className="text-[13px] text-muted hover:text-txt">{l(RES.projects.title)} ‹</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{row.name} <Badge v={row.status} /> <Badge v={row.type} tone="blue" /></span>}
        subtitle={<><span dir="ltr">{row.code}</span> · <Link className="text-info hover:underline" href={`/r/customers/${row.customerId}`}>{p.data.refs.customerId?.[row.customerId]}</Link></>}
        actions={<>
          {canU && <select className="inp w-auto btn-sm" value={row.status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((x) => <option key={x} value={x}>{w(x)}</option>)}</select>}
          {canU && <button className="btn btn-sm" onClick={() => setEdit(true)}><Icon name="Pencil" size={15} />{t("Edit", "تعديل")}</button>}
          {maps && <a className="btn btn-sm" href={maps} target="_blank" rel="noreferrer"><Icon name="MapPin" size={15} />{t("Map", "الخريطة")}</a>}
        </>}
      />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label={t("Progress", "نسبة الإنجاز")} value={`${row.progress}%`} sub={row.endDate ? `${t("Due", "الموعد")} ${row.endDate}` : undefined} tone={row.endDate && row.endDate < new Date().toISOString().slice(0, 10) && row.status !== "delivered" ? "bad" : undefined} />
            <Stat label={t("Capacity", "القدرة")} value={`${n(row.capacityKw, 2)} kWp`} sub={`${n(row.dailyConsumptionKwh, 1)} kWh/${t("day", "يوم")}`} />
            <Stat label={t("Contract value", "قيمة العقد")} value={money(row.contractValue)} sub={`${t("Invoiced", "المفوتر")} ${money(fin.invoiced)}`} />
            <Stat label={t("Profit", "الربح")} value={money(fin.profit)} tone={fin.profit >= 0 ? "good" : "bad"} sub={`${t("Margin", "الهامش")} ${fin.margin}%`} />
          </div>
          <div className="grid lg:grid-cols-3 gap-4">
            <div className="card card-pad lg:col-span-2"><div className="font-bold mb-3">{t("Project information", "بيانات المشروع")}</div>
              <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-3">{RES.projects.fields.filter((f) => !["description"].includes(f.k) && row[f.k] != null && row[f.k] !== "").map((f) => <div key={f.k}><dt className="text-[12px] font-semibold text-muted">{l(f.l)}</dt><dd><Cell f={f} row={row} refs={p.data.refs} /></dd></div>)}</dl>
              {row.description && <p className="mt-4 text-slate-600 whitespace-pre-wrap">{row.description}</p>}
            </div>
            <div className="card card-pad"><div className="font-bold mb-3">{t("Progress by phase", "التقدم حسب المرحلة")}</div>
              {sum.phases.length ? <div className="space-y-3">{sum.phases.map((ph: any) => <div key={ph.phase}><div className="flex justify-between text-[12.5px] mb-1"><span>{w(ph.phase)}</span><span className="text-muted">{ph.tasks} {t("tasks", "مهام")}</span></div><Progress value={ph.progress} /></div>)}</div> : <Empty text={t("Add tasks to track progress", "أضف مهاماً لتتبع التقدم")} />}
              {can("sales.create") && <div className="mt-5 pt-4 border-t border-line flex flex-wrap gap-2"><button className="btn btn-sm" onClick={() => setTab("bom")}>{t("Quote from BOM →", "عرض سعر من قائمة المواد ←")}</button></div>}
            </div>
          </div>
        </div>
      )}

      {tab === "design" && (
        <div className="space-y-4">
          <ResourceList resource="project_loads" fixed={{ projectId: id }} compact title={t("Electrical loads", "الأحمال الكهربائية")} onChanged={refresh} />
          <div className="card card-pad">
            <div className="font-bold mb-1">{t("System sizing calculator", "حاسبة تصميم النظام")}</div>
            <p className="text-muted text-[13px] mb-4">{t("Sizing uses peak sun hours, system efficiency and battery autonomy from the project, and the panels/inverters/batteries in your product catalog.", "يعتمد الحساب على ساعات الذروة وكفاءة النظام وأيام استقلالية البطاريات للمشروع وعلى المنتجات الموجودة في الكتالوج.")}</p>
            <div className="flex flex-wrap items-end gap-3 mb-4">
              <div className="min-w-64"><label className="label">{t("Panel model (optional)", "موديل اللوح (اختياري)")}</label><RefSelect res="products" value={panelId} onChange={setPanelId} /></div>
              <button className="btn" disabled={busy} onClick={() => calc(false)}>⚡ {t("Calculate", "احسب")}</button>
              {canU && <button className="btn btn-primary" disabled={busy || !design} onClick={() => calc(true)}>{t("Apply & generate BOM", "اعتماد وإنشاء قائمة المواد")}</button>}
            </div>
            {design && (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[[t("Connected load", "الحمل المتصل"), `${n(design.design.connectedW)} W`], [t("Daily energy", "الطاقة اليومية"), `${n(design.design.dailyKwh, 1)} kWh`], [t("Peak demand", "ذروة الطلب"), `${n(design.design.peakKw, 2)} kW`],
                    [t("Required PV", "القدرة المطلوبة"), `${n(design.design.requiredKw, 2)} kWp`], [t("Panels", "الألواح"), `${design.design.panels} × ${design.design.panelW} W`], [t("Array size", "قدرة المنظومة"), `${n(design.design.actualKw, 2)} kWp`],
                    [t("Inverter", "الإنفرتر"), `${n(design.design.inverterKw, 2)} kW`], [t("Battery", "البطارية"), design.design.batteryKwh ? `${n(design.design.batteryKwh, 1)} kWh` : "—"], [t("Annual production", "الإنتاج السنوي"), `${n(design.design.annualProductionKwh)} kWh`]].map(([k, v]) => (
                    <div key={String(k)} className="rounded-xl bg-sun-50 border border-sun/30 p-3"><div className="text-[12px] text-muted">{k}</div><div className="text-lg font-bold tabular-nums">{v}</div></div>))}
                </div>
                {design.design.loadsCount === 0 && <p className="mt-3 text-sun-600 text-sm">⚠ {t("No loads registered — using the daily consumption stored on the project.", "لا توجد أحمال مسجلة — يُستخدم الاستهلاك اليومي المسجل في المشروع.")}</p>}
                {design.missing?.length > 0 && <p className="mt-3 text-bad text-sm">⚠ {t("Missing in product catalog:", "غير متوفرة في كتالوج المنتجات:")} {design.missing.map((m: string) => w(m)).join("، ")}</p>}
              </>
            )}
          </div>
        </div>
      )}

      {tab === "bom" && (
        <div className="space-y-4">
          <div className="card anim-up">
            <div className="flex flex-wrap items-center gap-2 p-3 border-b border-line">
              <div className="font-bold">{t("Bill of materials", "قائمة المواد والمعدات")}</div>
              <div className="ms-auto flex flex-wrap gap-2">
                {can("projects.update") && <button className="btn btn-sm btn-primary" onClick={() => setModal({ k: "bom" })}>+ {t("Add item", "إضافة بند")}</button>}
                {can("procurement.create") && <button className="btn btn-sm" onClick={async () => { const x = await run(() => act("project.createPurchaseRequest", { projectId: id }), t("Purchase request created", "تم إنشاء طلب الشراء")); if (x) router.push(`/r/purchase_requests/${x.id}`); }}>{t("Request shortages", "طلب شراء للنقص")}</button>}
                {can("sales.create") && <div className="flex items-center gap-1"><input className="inp w-20 !min-h-[30px]" type="number" value={markup} onChange={(e) => setMarkup(e.target.value)} title={t("Markup %", "هامش %")} /><button className="btn btn-sm" onClick={async () => { const x = await run(() => act("project.createQuote", { projectId: id, markupPct: markup }), t("Quotation created", "تم إنشاء عرض السعر")); if (x) router.push(`/r/quotes/${x.id}`); }}>{t("Create quote", "إنشاء عرض سعر")}</button></div>}
              </div>
            </div>
            {!sum.bom.length ? <Empty text={t("No items yet. Use the design calculator or add items manually.", "لا توجد بنود. استخدم حاسبة التصميم أو أضف يدوياً.")} /> : (
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Product", "المنتج")}</th><th className="num">{t("Required", "المطلوب")}</th><th className="num">{t("Issued", "المصروف")}</th><th className="num">{t("In stock", "المتوفر")}</th><th className="num">{t("Unit cost", "التكلفة")}</th><th className="num">{t("Unit price", "السعر")}</th><th className="num">{t("Line cost", "تكلفة البند")}</th><th /></tr></thead>
                <tbody>{sum.bom.map((b: any) => { const short = b.quantity - b.issuedQty > b.stock; return (
                  <tr key={b.id}><td><div className="font-semibold">{b.name}</div><div className="text-xs text-muted">{b.sku} · {w(b.category)}</div></td><td className="num">{b.quantity}</td><td className="num">{b.issuedQty}</td>
                    <td className={`num ${short ? "text-bad font-bold" : ""}`}>{b.stock}</td><td className="num">{money(b.unitCost)}</td><td className="num">{money(b.unitPrice)}</td><td className="num font-semibold">{money(b.quantity * b.unitCost)}</td>
                    <td className="whitespace-nowrap text-end">{can("inventory.create") && b.quantity - b.issuedQty > 0 && <button className="btn btn-sm" onClick={() => setModal({ k: "issue", d: { type: "issue", productId: b.productId, projectId: id, qty: b.quantity - b.issuedQty } })}>{t("Issue", "صرف")}</button>}
                      {can("projects.update") && <button className="btn btn-sm btn-icon border-0 text-bad" onClick={() => setDelBom(b.id)}><Icon name="Trash2" size={15} /></button>}</td></tr>); })}
                  <tr className="font-bold bg-slate-50"><td colSpan={6}>{t("Totals", "الإجمالي")}</td><td className="num">{money(sum.bomCost)}</td><td /></tr>
                  <tr className="text-muted"><td colSpan={6}>{t("Selling price of BOM", "سعر بيع القائمة")}</td><td className="num">{money(sum.bomPrice)}</td><td /></tr></tbody></table></div>
            )}
          </div>
        </div>
      )}
      {tab === "tasks" && <ResourceList resource="tasks" fixed={{ projectId: id }} compact title={t("Tasks", "المهام")} onChanged={refresh} />}
      {tab === "team" && <ResourceList resource="project_team" fixed={{ projectId: id }} compact title={t("Assigned engineers & technicians", "المهندسون والفنيون المعينون")} />}
      {tab === "visits" && <ResourceList resource="field_visits" fixed={{ projectId: id }} compact title={t("Field visits", "الزيارات الميدانية")} />}
      {tab === "materials" && <div className="card anim-up">{!sum.issued.length ? <Empty /> : <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Date", "التاريخ")}</th><th>{t("Product", "المنتج")}</th><th className="num">{t("Qty", "الكمية")}</th><th className="num">{t("Unit cost", "التكلفة")}</th><th>{t("Source", "المصدر")}</th><th>{t("By", "بواسطة")}</th></tr></thead><tbody>{sum.issued.map((m: any) => <tr key={m.id}><td className="tabular-nums">{String(m.createdAt).slice(0, 10)}</td><td>{m.name} <span className="text-xs text-muted">{m.sku}</span></td><td className="num">{m.qty}</td><td className="num">{money(m.unitCost)}</td><td>{m.refType}</td><td>{m.by}</td></tr>)}</tbody></table></div>}</div>}
      {tab === "finance" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Stat label={t("Revenue (ledger)", "الإيراد (الدفاتر)")} value={money(fin.revenue)} /><Stat label={t("Materials cost", "تكلفة المواد")} value={money(fin.materials)} />
            <Stat label={t("Other direct costs", "تكاليف مباشرة أخرى")} value={money(fin.otherCosts)} /><Stat label={t("Net profit", "صافي الربح")} value={money(fin.profit)} tone={fin.profit >= 0 ? "good" : "bad"} /><Stat label={t("Collected", "المحصّل")} value={money(fin.collected)} sub={`${t("of", "من")} ${money(fin.invoiced)}`} />
          </div>
          <div className="card card-pad"><HBars data={[{ label: t("Revenue", "الإيراد"), value: fin.revenue }, { label: t("Materials", "المواد"), value: fin.materials }, { label: t("Other costs", "تكاليف أخرى"), value: fin.otherCosts }, { label: t("Estimated cost (BOM)", "التكلفة التقديرية"), value: sum.bomCost }]} fmt={money} /></div>
          <ResourceList resource="invoices" fixed={{ projectId: id }} compact title={t("Invoices", "الفواتير")} />
          <ResourceList resource="expenses" fixed={{ projectId: id }} compact title={t("Direct expenses", "المصروفات المباشرة")} />
        </div>
      )}
      {tab === "docs" && <div className="card"><DocumentsPanel entityType="projects" entityId={id} defaultCategory="photo" /></div>}
      {tab === "history" && <div className="card card-pad"><History entity="projects" id={id} /></div>}

      <Modal open={edit} onClose={() => setEdit(false)} wide title={t("Edit project", "تعديل المشروع")}><ResourceForm resource="projects" row={row} onCancel={() => setEdit(false)} onSaved={() => { setEdit(false); refresh(); }} /></Modal>
      <Modal open={modal?.k === "bom"} onClose={() => setModal(null)} wide title={t("Add BOM item", "إضافة بند للقائمة")}><ResourceForm resource="project_bom" defaults={{ projectId: id }} onCancel={() => setModal(null)} onSaved={() => { setModal(null); refresh(); }} /></Modal>
      {modal?.k === "issue" && <StockMoveModal open onClose={() => setModal(null)} defaults={modal.d} onDone={refresh} />}
      <Confirm open={delBom != null} text={t("Remove this BOM item?", "حذف هذا البند؟")} onNo={() => setDelBom(null)} onYes={async () => { const b = delBom; setDelBom(null); if (await run(() => call(`/api/r/project_bom/${b}`, "DELETE"), t("Removed", "تم الحذف"))) refresh(); }} />
    </>
  );
}

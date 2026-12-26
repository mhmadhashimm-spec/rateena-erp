"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { RES } from "@/lib/resources";
import { act, Badge, ErrorBox, Field, Loading, Modal, PageHeader, Progress, Tabs, useFetch, useRun, Empty } from "@/components/ui";
import { Cell, ResourceList } from "@/components/ResourceList";
import { ResourceForm } from "@/components/FormFields";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { History } from "@/components/GenericDetail";
import { PartModal } from "@/components/modals";

export function VisitDetail({ id }: { id: number }) {
  const { t, l, can, dt } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch(`/api/r/field_visits/${id}`);
  const [tab, setTab] = useState("work");
  const [modal, setModal] = useState<string | null>(null);
  const [fin, setFin] = useState({ report: "", hoursWorked: "" });
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const row = data.row;
  const list: { label: string; done: boolean }[] = row.checklist ?? [];
  const done = list.filter((x) => x.done).length;
  const canU = can("field.update");
  const editable = row.status !== "completed" && row.status !== "cancelled" && canU;
  const maps = row.latitude && row.longitude ? `https://www.google.com/maps?q=${row.latitude},${row.longitude}` : row.address ? `https://www.google.com/maps/search/${encodeURIComponent(row.address)}` : null;
  const go = async (name: string, body: any, msg: string) => { if (await run(() => act(name, { id, ...body }), msg)) reload(); };
  return (
    <>
      <PageHeader back={<Link href="/r/field_visits" className="text-[13px] text-muted hover:text-txt">{l(RES.field_visits.title)} ‹</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{row.number} <Badge v={row.kind} tone="blue" /> <Badge v={row.status} /></span>}
        subtitle={<>{data.refs.projectId?.[row.projectId]} · {dt(row.scheduledAt)}</>}
        actions={<>{row.status === "scheduled" && canU && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go("visit.start", {}, t("Visit started", "بدأت الزيارة"))}>▶ {t("Start visit", "بدء الزيارة")}</button>}
          {canU && <button className="btn btn-sm" onClick={() => setModal("edit")}><Icon name="Pencil" size={15} />{t("Edit", "تعديل")}</button>}{maps && <a className="btn btn-sm" href={maps} target="_blank" rel="noreferrer"><Icon name="MapPin" size={15} />{t("Navigate", "الموقع")}</a>}</>} />
      <Tabs tabs={[{ key: "work", label: t("Checklist & report", "قائمة الفحص والتقرير") }, { key: "materials", label: t("Materials used", "المواد المستخدمة") }, { key: "photos", label: t("Photos & files", "الصور والملفات") }, { key: "info", label: t("Details", "التفاصيل") }, { key: "history", label: t("History", "السجل") }]} value={tab} onChange={setTab} />
      {tab === "work" && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="card card-pad anim-up">
            <div className="flex items-center justify-between mb-3"><div className="font-bold">{t("Installation / inspection checklist", "قائمة فحص التركيب / المعاينة")}</div><div className="w-40"><Progress value={list.length ? Math.round((done / list.length) * 100) : 0} /></div></div>
            {!list.length && <Empty />}
            <ul className="space-y-1">{list.map((it, i) => (
              <li key={i}><label className={`flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 ${editable ? "cursor-pointer" : ""}`}>
                <input type="checkbox" className="mt-1 w-4 h-4 accent-[#248a18]" checked={it.done} disabled={!editable || busy} onChange={(e) => go("visit.toggle", { index: i, done: e.target.checked }, "")} />
                <span className={it.done ? "line-through text-muted" : ""}>{it.label}</span></label></li>))}</ul>
          </div>
          <div className="card card-pad anim-up">
            <div className="font-bold mb-3">{t("Visit report", "تقرير الزيارة")}</div>
            {row.status === "completed" ? (<><p className="whitespace-pre-wrap">{row.report || "—"}</p><p className="mt-3 text-muted text-sm">{t("Hours worked", "ساعات العمل")}: <b>{row.hoursWorked}</b> · {t("Completed", "اكتملت")}: {dt(row.completedAt)}</p></>) : (
              <div className="space-y-3">
                <Field label={t("Findings & work performed", "الملاحظات والأعمال المنفذة")}><textarea className="inp min-h-32" value={fin.report || row.report || ""} onChange={(e) => setFin({ ...fin, report: e.target.value })} disabled={!editable} /></Field>
                <Field label={t("Hours worked", "ساعات العمل")}><input className="inp" type="number" step="any" min="0" value={fin.hoursWorked} onChange={(e) => setFin({ ...fin, hoursWorked: e.target.value })} disabled={!editable} /></Field>
                {editable && <button className="btn btn-primary w-full" disabled={busy} onClick={async () => {
                  const body = { report: fin.report || row.report, hoursWorked: fin.hoursWorked };
                  if (done < list.length && !confirm(t(`${list.length - done} checklist item(s) are incomplete. Complete the visit anyway?`, `يوجد ${list.length - done} بند غير مكتمل. إنهاء الزيارة على أي حال؟`))) return;
                  go("visit.complete", { ...body, force: done < list.length }, t("Visit completed", "تم إنهاء الزيارة"));
                }}><Icon name="Check" size={15} />{t("Complete visit", "إنهاء الزيارة")}</button>}
              </div>)}
          </div>
        </div>
      )}
      {tab === "materials" && (
        <div className="space-y-3">
          {editable && can("inventory.create") && <button className="btn btn-primary btn-sm" onClick={() => setModal("part")}>+ {t("Issue material to this visit", "صرف مادة لهذه الزيارة")}</button>}
          <ResourceList resource="stock_movements" fixed={{ refId: id, refType: "field_visit" }} compact />
        </div>
      )}
      {tab === "photos" && <div className="card"><DocumentsPanel entityType="field_visits" entityId={id} defaultCategory="photo" /></div>}
      {tab === "info" && <div className="card card-pad"><dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4">{RES.field_visits.fields.map((f) => <div key={f.k}><dt className="text-[12px] font-semibold text-muted">{l(f.l)}</dt><dd><Cell f={f} row={row} refs={data.refs} /></dd></div>)}</dl></div>}
      {tab === "history" && <div className="card card-pad"><History entity="field_visits" id={id} /></div>}
      <Modal open={modal === "edit"} onClose={() => setModal(null)} wide title={t("Edit visit", "تعديل الزيارة")}><ResourceForm resource="field_visits" row={row} onCancel={() => setModal(null)} onSaved={() => { setModal(null); reload(); }} /></Modal>
      {modal === "part" && <PartModal open onClose={() => setModal(null)} action="visit.material" id={id} title={t("Issue material", "صرف مادة")} onDone={reload} />}
    </>
  );
}

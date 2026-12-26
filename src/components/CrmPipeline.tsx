"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { call, ErrorBox, Loading, Modal, PageHeader, useFetch, useRun } from "@/components/ui";
import { ResourceForm } from "@/components/FormFields";

const STAGES = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"];
const COLORS: Record<string, string> = { new: "#2563eb", contacted: "#0ea5a4", qualified: "#8b5cf6", proposal: "#f5a524", negotiation: "#d98a0b", won: "#15935f", lost: "#d6403a" };

export function CrmPipeline() {
  const { t, w, money, can } = useApp();
  const router = useRouter();
  const { run } = useRun();
  const { data, error, loading, reload } = useFetch("/api/r/leads?pageSize=500&sort=created_at&dir=desc");
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [add, setAdd] = useState(false);
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const canU = can("crm.update");
  const move = async (id: number, stage: string) => {
    const row = data.rows.find((r: any) => r.id === id);
    if (!row || row.stage === stage) return;
    if (await run(() => call(`/api/r/leads/${id}`, "PATCH", { stage }), t("Stage updated", "تم تحديث المرحلة"))) reload();
  };
  return (
    <>
      <PageHeader title={t("Leads pipeline", "مسار العملاء المحتملين")} subtitle={t("Drag a card to move a lead between stages. Convert qualified leads to customers from the lead page.", "اسحب البطاقة لنقل العميل المحتمل بين المراحل. حوّل العملاء المؤهلين إلى عملاء من صفحة العميل المحتمل.")}
        actions={can("crm.create") && <button className="btn btn-primary" onClick={() => setAdd(true)}>+ {t("New lead", "عميل محتمل جديد")}</button>} />
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((st) => {
          const items = data.rows.filter((r: any) => r.stage === st);
          return (
            <div key={st} className={`w-72 shrink-0 rounded-2xl bg-slate-200/50 p-2.5 transition-colors ${over === st ? "bg-sun-50 ring-2 ring-sun" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(st); }} onDragLeave={() => setOver(null)} onDrop={() => { setOver(null); if (drag != null && canU) move(drag, st); setDrag(null); }}>
              <div className="flex items-center justify-between px-1.5 py-1 mb-2"><div className="flex items-center gap-2 font-bold text-[13px]"><i className="w-2.5 h-2.5 rounded-full" style={{ background: COLORS[st] }} />{w(st)}<span className="text-muted font-normal">{items.length}</span></div>
                <span className="text-[11.5px] text-muted tabular-nums">{money(items.reduce((s: number, r: any) => s + r.estimatedValue, 0))}</span></div>
              <div className="space-y-2 min-h-16">
                {items.map((l: any) => (
                  <div key={l.id} draggable={canU} onDragStart={() => setDrag(l.id)} onClick={() => router.push(`/r/leads/${l.id}`)} className="card card-pad !p-3 cursor-pointer hover:shadow-md transition-shadow anim-up">
                    <div className="font-semibold truncate">{l.name}</div>{l.company && <div className="text-xs text-muted truncate">{l.company}</div>}
                    <div className="flex items-center justify-between mt-2 text-xs"><b className="tabular-nums">{money(l.estimatedValue)}</b>{l.expectedCloseDate && <span className="text-muted">{l.expectedCloseDate}</span>}</div>
                    {l.customerId && <Link href={`/r/customers/${l.customerId}`} onClick={(e) => e.stopPropagation()} className="badge b-green mt-2">{t("Customer", "عميل")}<Icon name="Check" size={12} /></Link>}
                  </div>))}
              </div>
            </div>);
        })}
      </div>
      <Modal open={add} onClose={() => setAdd(false)} wide title={t("New lead", "عميل محتمل جديد")}><ResourceForm resource="leads" onCancel={() => setAdd(false)} onSaved={() => { setAdd(false); reload(); }} /></Modal>
    </>
  );
}

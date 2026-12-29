"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { RES, resPerm } from "@/lib/resources";
import { act, Badge, call, Confirm, ErrorBox, Loading, Modal, PageHeader, Stat, Tabs, useFetch, useRun, Empty } from "@/components/ui";
import { Cell, ResourceList } from "@/components/ResourceList";
import { ResourceForm } from "@/components/FormFields";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { MessageModal, PartModal, PaymentModal, StockMoveModal } from "@/components/modals";

export function History({ entity, id }: { entity: string; id: number }) {
  const { t, dt } = useApp();
  const { data, loading } = useFetch(`/api/history?entity=${entity}&id=${id}`);
  if (loading) return <Loading rows={3} />;
  if (!data?.rows.length) return <Empty text={t("No history yet", "لا يوجد سجل بعد")} />;
  return (
    <div className="space-y-3">
      {data.rows.map((h: any) => (
        <div key={h.id} className="flex gap-3 text-sm">
          <i className="mt-2 w-2 h-2 rounded-full bg-sun shrink-0" />
          <div className="min-w-0"><div><b>{h.userName}</b> · <Badge v={h.action === "post" ? "posted" : h.action} tone="blue" /> <span className="text-muted text-xs">{dt(h.createdAt)}</span></div>
            <div className="text-muted">{h.summary}</div>
            {h.changes && h.action === "update" && <div className="text-xs mt-1 bg-slate-50 rounded-lg p-2 overflow-x-auto" dir="ltr">{Object.entries(h.changes).map(([k, c]: any) => <div key={k}><b>{k}</b>: {String(c.from ?? "∅")} → {String(c.to ?? "∅")}</div>)}</div>}</div>
        </div>
      ))}
    </div>
  );
}

export function GenericDetail({ resource, id }: { resource: string; id: number }) {
  const r = RES[resource];
  const { t, l, can, money, n } = useApp();
  const router = useRouter();
  const { run } = useRun();
  const { data, error, loading, reload } = useFetch(`/api/r/${resource}/${id}`);
  const [tab, setTab] = useState("details");
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const [modal, setModal] = useState<string | null>(null);
  const stats = useFetch(["customers", "suppliers", "products"].includes(resource) ? `/api/stats/${resource}/${id}` : null);
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const row = data.row;
  const name = row.number ?? row.code ?? row.name ?? row.title ?? row.subject ?? `#${row.id}`;
  const sub = [row.name && row.number ? row.name : null, row.subject].filter(Boolean)[0];

  const submit = (entityType: string) => run(() => act("approval.submit", { entityType, id }), t("Submitted", "تم الإرسال")).then((x) => x && reload());
  const buttons: ReactNode[] = [];
  const B = (key: string, label: ReactNode, onClick: () => void, cls = "") => buttons.push(<button key={key} className={`btn btn-sm ${cls}`} onClick={onClick}>{label}</button>);
  if (resource === "leads" && !row.customerId && can("crm.create")) B("conv", t("Convert to customer", "تحويل إلى عميل"), async () => { const x = await run(() => act("lead.convert", { id }), t("Converted", "تم التحويل")); if (x) router.push(`/r/customers/${x.id}`); }, "btn-primary");
  if (resource === "customers" && (can("finance.read") || can("sales.read") || can("crm.read"))) B("stmt", <><Icon name="FileText" size={15} />{t("Account statement", "كشف الحساب")}</>, () => router.push(`/customers/${id}`));
  if (["leads", "customers"].includes(resource) && can("crm.create")) B("msg", <><Icon name="Mail" size={15} />{t("Send message", "إرسال رسالة")}</>, () => setModal("msg"));
  if (resource === "expenses" && ["draft", "rejected"].includes(row.status) && can("finance.update")) B("sub", t("Submit for approval", "إرسال للاعتماد"), () => submit("expense"), "btn-primary");
  if (resource === "leave_requests" && ["draft", "rejected"].includes(row.status)) B("sub", t("Submit for approval", "إرسال للاعتماد"), () => submit("leave_request"), "btn-primary");
  if (resource === "commissions" && row.status === "pending" && can("sales.update")) B("sub", t("Submit for approval", "إرسال للاعتماد"), () => submit("commission"), "btn-primary");
  if (resource === "supplier_invoices") {
    if (row.status === "draft" && can("procurement.update")) B("post", t("Post to ledger", "ترحيل إلى الدفاتر"), async () => { if (await run(() => act("supplierInvoice.post", { id }), t("Posted", "تم الترحيل"))) reload(); }, "btn-primary");
    if (["posted", "partial"].includes(row.status) && can("finance.create")) B("pay", t("Record payment", "تسجيل دفعة"), () => setModal("pay"), "btn-primary");
  }
  if (resource === "maintenance_requests" && can("maintenance.update")) B("part", <><Icon name="PackagePlus" size={15} />{t("Issue spare part", "صرف قطعة غيار")}</>, () => setModal("part"));
  if (resource === "products" && can("inventory.create")) B("mv", <><Icon name="ArrowLeftRight" size={15} />{t("Stock movement", "حركة مخزون")}</>, () => setModal("mv"), "btn-primary");

  const tabs = [{ key: "details", label: t("Details", "التفاصيل") }, ...(r.related ?? []).filter((x) => can(resPerm(RES[x.resource], "read"))).map((x) => ({ key: x.resource, label: l(x.title) })),
    ...(r.docs && can("documents.read") ? [{ key: "docs", label: t("Documents", "المستندات") }] : []), { key: "history", label: t("History", "السجل") }];
  const rel = (r.related ?? []).find((x) => x.resource === tab);
  const canEdit = can(resPerm(r, "update")) && r.allow?.update !== false;
  const canDel = can(resPerm(r, "delete")) && r.allow?.delete !== false;
  return (
    <>
      <PageHeader
        back={<Link href={`/r/${resource}`} className="text-[13px] text-muted hover:text-txt">{l(r.title)} ‹</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{name} {row.status && <Badge v={row.status} />}{row.stage && <Badge v={row.stage} />}</span>}
        subtitle={sub ?? l(r.singular)}
        actions={<>{buttons}{canEdit && <button className="btn btn-sm" onClick={() => setEdit(true)}><Icon name="Pencil" size={15} />{t("Edit", "تعديل")}</button>}{canDel && <button className="btn btn-sm btn-danger" onClick={() => setDel(true)}><Icon name="Trash2" size={15} /></button>}</>}
      />
      {stats.data?.items?.length > 0 && <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">{stats.data.items.map((s: any, i: number) => <Stat key={i} label={l(s.label)} value={s.type === "money" ? money(s.value) : typeof s.value === "number" ? n(s.value, s.value % 1 ? 2 : 0) : s.value} tone={s.tone} />)}</div>}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === "details" && (
        <div className="card card-pad anim-up">
          <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4">
            {r.fields.filter((f) => !f.enc || row[f.k]).map((f) => (
              <div key={f.k} className={f.t === "textarea" ? "sm:col-span-2 lg:col-span-3" : ""}><dt className="text-[12px] font-semibold text-muted mb-0.5">{l(f.l)}</dt><dd className="break-words">{f.t === "textarea" ? <p className="whitespace-pre-wrap">{row[f.k] || "—"}</p> : <Cell f={f} row={row} refs={data.refs} />}</dd></div>
            ))}
          </dl>
        </div>
      )}
      {rel && <ResourceList resource={rel.resource} fixed={{ [rel.fk]: id, ...(rel.fk === "refId" ? { refType: "maintenance_request" } : {}) }} compact title={l(rel.title)} />}
      {tab === "docs" && <div className="card"><DocumentsPanel entityType={resource} entityId={id} /></div>}
      {tab === "history" && <div className="card card-pad"><History entity={resource} id={id} /></div>}
      <Modal open={edit} onClose={() => setEdit(false)} wide title={`${t("Edit", "تعديل")} — ${l(r.singular)}`}><ResourceForm resource={resource} row={row} onCancel={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} /></Modal>
      <Confirm open={del} text={t("Delete this record permanently?", "هل تريد حذف هذا السجل نهائياً؟")} onNo={() => setDel(false)} onYes={async () => { setDel(false); if (await run(() => call(`/api/r/${resource}/${id}`, "DELETE"), t("Deleted", "تم الحذف"))) router.push(`/r/${resource}`); }} />
      {modal === "msg" && <MessageModal open onClose={() => setModal(null)} recipient={{ phone: row.phone, email: row.email }} entityType={resource} entityId={id} />}
      {modal === "pay" && <PaymentModal open onClose={() => setModal(null)} direction="out" target={{ id, number: row.number, outstanding: Math.round((row.total - row.paidAmount) * 100) / 100 }} onDone={reload} />}
      {modal === "part" && <PartModal open onClose={() => setModal(null)} action="maintenance.part" id={id} title={t("Issue spare part", "صرف قطعة غيار")} onDone={reload} />}
      {modal === "mv" && <StockMoveModal open onClose={() => setModal(null)} defaults={{ productId: id }} onDone={reload} />}
    </>
  );
}

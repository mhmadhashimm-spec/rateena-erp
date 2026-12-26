"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/i18n";
import { act, call, Field, Modal, useRun } from "@/components/ui";
import { RefSelect } from "@/components/FormFields";

const Footer = ({ onClose, onOk, busy, label }: { onClose: () => void; onOk: () => void; busy: boolean; label?: string }) => {
  const { t } = useApp();
  return <><button className="btn" onClick={onClose}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" disabled={busy} onClick={onOk}>{busy ? <span className="spinner" /> : label ?? t("Save", "حفظ")}</button></>;
};

export function PaymentModal({ open, onClose, direction, target, onDone }: { open: boolean; onClose: () => void; direction: "in" | "out"; target: { id: number; number: string; outstanding: number }; onDone: () => void }) {
  const { t, l, w, money } = useApp();
  const { run, busy } = useRun();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [v, setV] = useState<any>({ amount: target.outstanding, method: "bank_transfer", paymentDate: new Date().toISOString().slice(0, 10), reference: "", accountId: "" });
  useEffect(() => { if (open) { setV((s: any) => ({ ...s, amount: target.outstanding })); call("/api/r/accounts?pageSize=100&sort=code&dir=asc").then((d) => setAccounts(d.rows.filter((a: any) => ["cash", "bank"].includes(a.subtype)))).catch(() => {}); } }, [open, target.outstanding]);
  const methods = ["cash", "bank_transfer", "cheque", "card", "other"];
  return (
    <Modal open={open} onClose={onClose} title={`${direction === "in" ? t("Record receipt", "تسجيل قبض") : t("Record payment", "تسجيل دفع")} — ${target.number}`}
      footer={<Footer onClose={onClose} busy={busy} label={t("Post", "ترحيل")} onOk={async () => {
        const body = { ...v, direction, [direction === "in" ? "invoiceId" : "supplierInvoiceId"]: target.id };
        if (await run(() => act("payment.record", body), t("Payment posted", "تم ترحيل الدفعة"))) { onClose(); onDone(); }
      }} />}>
      <div className="grid sm:grid-cols-2 gap-3.5">
        <Field label={t("Outstanding", "المتبقي")}><div className="inp bg-slate-50 font-bold tabular-nums">{money(target.outstanding)}</div></Field>
        <Field label={t("Amount", "المبلغ")} req><input className="inp" type="number" step="any" min="0" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} /></Field>
        <Field label={t("Cash / bank account", "حساب الصندوق / البنك")} req>
          <select className="inp" value={v.accountId} onChange={(e) => setV({ ...v, accountId: e.target.value })}><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {l([a.name, a.nameAr])}</option>)}</select>
        </Field>
        <Field label={t("Method", "الطريقة")}><select className="inp" value={v.method} onChange={(e) => setV({ ...v, method: e.target.value })}>{methods.map((m) => <option key={m} value={m}>{w(m)}</option>)}</select></Field>
        <Field label={t("Date", "التاريخ")}><input className="inp" type="date" value={v.paymentDate} onChange={(e) => setV({ ...v, paymentDate: e.target.value })} /></Field>
        <Field label={t("Reference", "المرجع")}><input className="inp" value={v.reference} onChange={(e) => setV({ ...v, reference: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function StockMoveModal({ open, onClose, defaults, onDone }: { open: boolean; onClose: () => void; defaults?: Record<string, any>; onDone: () => void }) {
  const { t, w } = useApp();
  const { run, busy } = useRun();
  const [v, setV] = useState<any>({ type: "receipt", qty: "", ...defaults });
  const set = (k: string, x: any) => setV((s: any) => ({ ...s, [k]: x }));
  return (
    <Modal open={open} onClose={onClose} wide title={t("Stock movement", "حركة مخزون")}
      footer={<Footer onClose={onClose} busy={busy} onOk={async () => { if (await run(() => act("stock.move", v), t("Movement recorded", "تم تسجيل الحركة"))) { onClose(); onDone(); } }} />}>
      <div className="grid sm:grid-cols-2 gap-3.5">
        <Field label={t("Movement type", "نوع الحركة")} req><select className="inp" value={v.type} onChange={(e) => set("type", e.target.value)}>{["receipt", "issue", "return", "transfer", "adjustment"].map((x) => <option key={x} value={x}>{x === "transfer" ? t("Transfer", "تحويل") : w(x)}</option>)}</select></Field>
        <Field label={t("Product", "المنتج")} req><RefSelect res="products" value={v.productId} onChange={(x) => set("productId", x)} /></Field>
        <Field label={v.type === "transfer" ? t("From warehouse", "من مستودع") : t("Warehouse", "المستودع")} req><RefSelect res="warehouses" value={v.warehouseId} onChange={(x) => set("warehouseId", x)} /></Field>
        {v.type === "transfer" && <Field label={t("To warehouse", "إلى مستودع")} req><RefSelect res="warehouses" value={v.toWarehouseId} onChange={(x) => set("toWarehouseId", x)} /></Field>}
        <Field label={v.type === "adjustment" ? t("Quantity (+/−)", "الكمية (+/−)") : t("Quantity", "الكمية")} req><input className="inp" type="number" step="any" value={v.qty} onChange={(e) => set("qty", e.target.value)} /></Field>
        {v.type === "receipt" && <Field label={t("Unit cost", "تكلفة الوحدة")}><input className="inp" type="number" step="any" min="0" value={v.unitCost ?? ""} onChange={(e) => set("unitCost", e.target.value)} /></Field>}
        {(v.type === "issue" || v.type === "return") && <Field label={t("Project", "المشروع")}><RefSelect res="projects" value={v.projectId} onChange={(x) => set("projectId", x)} /></Field>}
        <Field label={t("Serial numbers (one per line / comma)", "الأرقام التسلسلية (سطر لكل رقم)")} wide><textarea className="inp" dir="ltr" value={v.serials ?? ""} onChange={(e) => set("serials", e.target.value)} /></Field>
        <Field label={t("Note / reason", "ملاحظة / السبب")} wide><input className="inp" value={v.note ?? ""} onChange={(e) => set("note", e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function PartModal({ open, onClose, action, id, onDone, title }: { open: boolean; onClose: () => void; action: string; id: number; onDone: () => void; title: string }) {
  const { t } = useApp();
  const { run, busy } = useRun();
  const [v, setV] = useState<any>({ qty: "" });
  const set = (k: string, x: any) => setV((s: any) => ({ ...s, [k]: x }));
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<Footer onClose={onClose} busy={busy} onOk={async () => { if (await run(() => act(action, { ...v, id }), t("Material issued", "تم صرف المادة"))) { onClose(); setV({ qty: "" }); onDone(); } }} />}>
      <div className="grid sm:grid-cols-2 gap-3.5">
        <Field label={t("Product", "المنتج")} req wide><RefSelect res="products" value={v.productId} onChange={(x) => set("productId", x)} /></Field>
        <Field label={t("From warehouse", "من مستودع")} req><RefSelect res="warehouses" value={v.warehouseId} onChange={(x) => set("warehouseId", x)} /></Field>
        <Field label={t("Quantity", "الكمية")} req><input className="inp" type="number" step="any" min="0" value={v.qty} onChange={(e) => set("qty", e.target.value)} /></Field>
        <Field label={t("Serial numbers (if tracked)", "الأرقام التسلسلية (إن وجدت)")} wide><textarea className="inp" dir="ltr" value={v.serials ?? ""} onChange={(e) => set("serials", e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function MessageModal({ open, onClose, recipient, entityType, entityId }: { open: boolean; onClose: () => void; recipient?: { phone?: string; email?: string }; entityType: string; entityId: number }) {
  const { t, w } = useApp();
  const { run, busy } = useRun();
  const [v, setV] = useState<any>({ channel: "whatsapp", recipient: recipient?.phone ?? "", subject: "", body: "" });
  const set = (k: string, x: any) => setV((s: any) => ({ ...s, [k]: x }));
  const pick = (ch: string) => setV((s: any) => ({ ...s, channel: ch, recipient: (ch === "email" ? recipient?.email : recipient?.phone) ?? "" }));
  return (
    <Modal open={open} onClose={onClose} title={t("Send message", "إرسال رسالة")} footer={<Footer onClose={onClose} busy={busy} label={t("Send", "إرسال")} onOk={async () => { if (await run(() => act("message.queue", { ...v, entityType, entityId }), t("Message queued", "تمت إضافة الرسالة إلى قائمة الإرسال"))) onClose(); }} />}>
      <div className="grid gap-3.5">
        <Field label={t("Channel", "القناة")}><select className="inp" value={v.channel} onChange={(e) => pick(e.target.value)}>{["whatsapp", "email", "sms"].map((c) => <option key={c} value={c}>{w(c)}</option>)}</select></Field>
        <Field label={t("Recipient", "المستلم")} req><input className="inp" dir="ltr" value={v.recipient} onChange={(e) => set("recipient", e.target.value)} /></Field>
        {v.channel === "email" && <Field label={t("Subject", "الموضوع")}><input className="inp" value={v.subject} onChange={(e) => set("subject", e.target.value)} /></Field>}
        <Field label={t("Message", "الرسالة")} req><textarea className="inp" value={v.body} onChange={(e) => set("body", e.target.value)} /></Field>
        <p className="text-xs text-muted">{t("Messages are delivered through the channel configured under Administration → Integrations; otherwise they stay queued in the outbox.", "تُرسل الرسائل عبر القناة المهيأة في الإدارة ← التكاملات، وإلا تبقى في قائمة الصادر.")}</p>
      </div>
    </Modal>
  );
}

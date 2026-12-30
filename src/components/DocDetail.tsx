"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { RES, resPerm } from "@/lib/resources";
import { act, Badge, call, Confirm, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Tabs, useFetch, useRun } from "@/components/ui";
import { Cell, ResourceList } from "@/components/ResourceList";
import { RefSelect, ResourceForm } from "@/components/FormFields";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { History } from "@/components/GenericDetail";
import { amountInWords } from "@/lib/words";
import { PaymentModal } from "@/components/modals";

const DOCTYPE: Record<string, string> = { quotes: "quote", sales_orders: "order", invoices: "invoice", proforma_invoices: "proforma", purchase_requests: "request", supplier_quotes: "quote", purchase_orders: "order" };
const APPROVAL: Record<string, string> = { quotes: "quote", purchase_orders: "purchase_order", purchase_requests: "purchase_request" };
type Line = { productId: number | null; description: string; quantity: any; unitPrice: any; discountPct?: any; receivedQty?: number; id?: number; trackSerial?: boolean; listPrice?: any; priceCurrency?: string | null; origPrice?: any };
const r2 = (n: number) => Math.round(n * 100) / 100;

function LineEditor({ kind, lines, setLines }: { kind: "sales" | "purchase"; lines: Line[]; setLines: (l: Line[]) => void }) {
  const { t, n, money, user, fxRate, aedRate, fxBasis, currency } = useApp();
  // Convert a product price (entered in its own currency) into document currency at today's board rate.
  const conv = (amt: any, pc?: string | null) => {
    const a = Number(amt) || 0;
    const pcu = (pc || currency || "USD").toUpperCase();
    const dcu = (currency || "USD").toUpperCase();
    if (pcu === dcu) return r2(a);
    const rate = (c: string) => (c === "SDG" ? 1 : c === "USD" ? fxRate : c === "AED" ? aedRate : 0);
    const t1 = pcu === "SDG" ? 1 : fxBasis === "USD" ? fxRate : fxBasis === "AED" ? aedRate : rate(pcu), t2 = rate(dcu);
    return !t1 || !t2 ? r2(a) : r2(a * (t1 / t2));
  };
  const upd = (i: number, p: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const pick = async (i: number, pid: number | null) => {
    if (!pid) return upd(i, { productId: null, listPrice: null, priceCurrency: null, origPrice: null });
    const d = await call(`/api/r/products/${pid}`);
    const p = d.row;
    const raw = kind === "sales" ? p.salePrice : p.costPrice;
    upd(i, { productId: pid, description: `${p.name} (${p.sku})`, unitPrice: conv(raw, p.priceCurrency), listPrice: conv(raw, p.priceCurrency), priceCurrency: p.priceCurrency ?? null, origPrice: raw });
  };
  const unlimited = !!user?.perms?.includes("*");
  // Seller price band hint: floor = list price, cap = list + user's allowed %.
  const band = (l: Line) => {
    if (kind !== "sales" || unlimited || l.listPrice == null) return null;
    const list = Number(l.listPrice);
    const cap = r2(list * (1 + Number(user?.priceIncreasePct ?? 0) / 100));
    const eff = Number(l.unitPrice) * (1 - Number(l.discountPct ?? 0) / 100);
    return { list, cap, bad: eff < list - 0.005 || eff > cap + 0.005 };
  };
  return (
    <div className="overflow-x-auto">
      <table className="tbl min-w-[760px]">
        <thead><tr><th className="w-64">{t("Product", "المنتج")}</th><th>{t("Description", "الوصف")}</th><th className="w-24">{t("Qty", "الكمية")}</th><th className="w-32">{t("Unit price", "سعر الوحدة")}</th><th className="w-32 text-end">{t("Total", "الإجمالي")}</th><th className="w-10" /></tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td><RefSelect res="products" value={l.productId} onChange={(v) => pick(i, v)} placeholder={t("Product (optional)", "منتج (اختياري)")} />{kind === "sales" && !l.productId && !unlimited && <div className="text-[11px] text-amber-600 mt-1">{t("Free lines are admin-only", "البنود الحرة للمشرف فقط")}</div>}</td>
              <td><input className="inp" value={l.description} onChange={(e) => upd(i, { description: e.target.value })} /></td>
              <td><input className="inp" type="number" step="any" min="0" value={l.quantity} onChange={(e) => upd(i, { quantity: e.target.value })} /></td>
              <td><input className="inp" type="number" step="any" min="0" value={l.unitPrice} onChange={(e) => upd(i, { unitPrice: e.target.value })} />
                {band(l) && <div className={`text-[11px] mt-1 leading-snug ${band(l)!.bad ? "text-bad font-semibold" : "text-muted"}`}>{t("List", "الأساسي")}: {money(band(l)!.list)} · {t("Your max", "حدك الأعلى")}: {money(band(l)!.cap)}</div>}
              </td>
              <td className="num font-semibold">{n(r2(Number(l.quantity) * Number(l.unitPrice)) || 0, 2)}</td>
              <td><button className="btn btn-sm btn-icon border-0 text-bad" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Icon name="X" size={15} /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="btn btn-sm mt-3" onClick={() => setLines([...lines, { productId: null, description: "", quantity: 1, unitPrice: 0, discountPct: 0 }])}>+ {t("Add line", "إضافة بند")}</button>
    </div>
  );
}

function Compare({ id, onChanged }: { id: number; onChanged: () => void }) {
  const { t, money, can } = useApp();
  const { run } = useRun();
  const router = useRouter();
  const { data, loading, reload } = useFetch(`/api/compare/${id}`);
  if (loading && !data) return <Loading />;
  if (!data?.quotes.length) return <div className="card card-pad"><Empty text={t("No supplier quotes yet. Add quotes from suppliers to compare prices.", "لا توجد عروض موردين بعد. أضف عروضاً للمقارنة.")} /></div>;
  const price = (q: any, line: any) => data.qlines.find((x: any) => x.docId === q.id && ((line.productId && x.productId === line.productId) || x.description === line.description));
  const best = (line: any) => Math.min(...data.quotes.map((q: any) => price(q, line)?.unitPrice ?? Infinity));
  const minTotal = Math.min(...data.quotes.map((q: any) => q.total));
  return (
    <div className="card overflow-x-auto anim-up">
      <table className="tbl">
        <thead><tr><th>{t("Item", "البند")}</th><th className="num">{t("Qty", "الكمية")}</th>{data.quotes.map((q: any) => <th key={q.id} className="text-center"><div>{q.supplier}</div><div className="font-normal text-[11px]">{q.number} · ★{q.rating}</div></th>)}</tr></thead>
        <tbody>
          {data.lines.map((l: any) => { const b = best(l); return (
            <tr key={l.id}><td>{l.description}</td><td className="num">{l.quantity}</td>{data.quotes.map((q: any) => { const p = price(q, l); return <td key={q.id} className={`num text-center ${p && p.unitPrice === b ? "bg-green-50 text-ok font-bold" : ""}`}>{p ? money(p.unitPrice) : "—"}</td>; })}</tr>); })}
          <tr className="font-bold bg-slate-50"><td colSpan={2}>{t("Quote total", "إجمالي العرض")}</td>{data.quotes.map((q: any) => <td key={q.id} className={`num text-center ${q.total === minTotal ? "text-ok" : ""}`}>{money(q.total)}</td>)}</tr>
          <tr><td colSpan={2}>{t("Delivery (days)", "مدة التوريد (يوم)")}</td>{data.quotes.map((q: any) => <td key={q.id} className="num text-center">{q.deliveryDays}</td>)}</tr>
          <tr><td colSpan={2}>{t("Status", "الحالة")}</td>{data.quotes.map((q: any) => <td key={q.id} className="text-center"><Badge v={q.status} /></td>)}</tr>
          {can("procurement.create") && <tr><td colSpan={2} /> {data.quotes.map((q: any) => <td key={q.id} className="text-center"><button className="btn btn-sm btn-primary" onClick={async () => { const x = await run(() => act("po.fromRequest", { requestId: id, quoteId: q.id }), t("Purchase order created", "تم إنشاء أمر الشراء")); if (x) router.push(`/r/purchase_orders/${x.id}`); else reload(); onChanged(); }}>{t("Order from this", "أمر شراء من هذا العرض")}</button></td>)}</tr>}
        </tbody>
      </table>
    </div>
  );
}

function ReceiveModal({ po, lines, onClose, onDone }: { po: any; lines: Line[]; onClose: () => void; onDone: () => void }) {
  const { t } = useApp();
  const { run, busy } = useRun();
  const open = lines.filter((l) => Number(l.quantity) - Number(l.receivedQty ?? 0) > 0);
  const [rows, setRows] = useState<Record<number, { qty: any; serials: string }>>(() => Object.fromEntries(open.map((l) => [l.id!, { qty: Number(l.quantity) - Number(l.receivedQty ?? 0), serials: "" }])));
  const [wh, setWh] = useState<number | null>(po.warehouseId);
  return (
    <Modal open onClose={onClose} wide title={`${t("Receive goods", "استلام بضائع")} — ${po.number}`} footer={<><button className="btn" onClick={onClose}>{t("Cancel", "إلغاء")}</button>
      <button className="btn btn-primary" disabled={busy} onClick={async () => {
        const body = { orderId: po.id, warehouseId: wh, lines: open.map((l) => ({ lineId: l.id, qty: rows[l.id!].qty, serials: rows[l.id!].serials.split(/[\n,;]+/) })) };
        if (await run(() => act("po.receive", body), t("Goods received into stock", "تم استلام البضائع في المخزون"))) { onClose(); onDone(); }
      }}>{busy ? <span className="spinner" /> : t("Confirm receipt", "تأكيد الاستلام")}</button></>}>
      <Field label={t("Receiving warehouse", "مستودع الاستلام")} req><RefSelect res="warehouses" value={wh} onChange={setWh} /></Field>
      <div className="mt-4 space-y-3">
        {open.map((l) => (
          <div key={l.id} className="rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-3"><div className="flex-1 min-w-48 font-semibold">{l.description}<div className="text-xs text-muted font-normal">{t("Ordered", "المطلوب")} {l.quantity} · {t("Received", "المستلم")} {l.receivedQty}</div></div>
              <input className="inp w-28" type="number" step="any" min="0" value={rows[l.id!].qty} onChange={(e) => setRows({ ...rows, [l.id!]: { ...rows[l.id!], qty: e.target.value } })} /></div>
            {l.trackSerial && <textarea className="inp mt-2" dir="ltr" placeholder={t("Serial numbers (one per line)", "الأرقام التسلسلية (سطر لكل رقم)")} value={rows[l.id!].serials} onChange={(e) => setRows({ ...rows, [l.id!]: { ...rows[l.id!], serials: e.target.value } })} />}
          </div>
        ))}
        {!open.length && <Empty text={t("Everything has been received", "تم استلام كل البنود")} />}
      </div>
    </Modal>
  );
}

export function DocDetail({ kind, resource, id }: { kind: "sales" | "purchase"; resource: string; id: number }) {
  const r = RES[resource];
  const docType = DOCTYPE[resource];
  const { t, l, w, can, money, n, company, trading, companyPhone, companyEmail, companyWebsite, companyAddress, companyRegNumber, currency, fxRate, aedRate, fxBasis } = useApp();
  const router = useRouter();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch(`/api/r/${resource}/${id}`);
  const lines = useFetch(`/api/doc-lines?kind=${kind}&docType=${docType}&docId=${id}`);
  const partyId = data?.row?.[kind === "sales" ? "customerId" : "supplierId"];
  const partyInfo = useFetch(partyId ? `/api/r/${kind === "sales" ? "customers" : "suppliers"}/${partyId}` : null, [partyId]);
  const partyRow = partyInfo.data?.row;
  const [tab, setTab] = useState("lines");
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const [draft, setDraft] = useState<Line[] | null>(null);
  const [head, setHead] = useState<{ discountAmount: any; taxRate: any }>({ discountAmount: 0, taxRate: 0 });
  const [modal, setModal] = useState<string | null>(null);
  const [pct, setPct] = useState("30");
  const [newDoc, setNewDoc] = useState<any>(null);
  const row = data?.row;
  useEffect(() => { if (row) setHead({ discountAmount: row.discountAmount ?? 0, taxRate: row.taxRate ?? 0 }); }, [row]);
  useEffect(() => {
    if (!lines.data) return;
    const st = String(row?.status ?? "");
    const isEd = kind === "sales" ? st === "draft" : docType === "quote" ? st !== "selected" : st === "draft";
    const rateOf = (c: string) => (c === "SDG" ? 1 : c === "USD" ? fxRate : c === "AED" ? aedRate : 0);
    const dcu = String(currency || "USD").toUpperCase();
    setDraft(lines.data.rows.map((x: any) => {
      const base: Line = { id: x.id, productId: x.productId, description: x.description, quantity: x.quantity, unitPrice: x.unitPrice, discountPct: 0, receivedQty: x.receivedQty, trackSerial: x.trackSerial, listPrice: x.listPrice, priceCurrency: x.priceCurrency };
      // Reprice editable (draft) lines at today's board rate: scale by
      // newList/storedList so each line keeps its ratio over the list price.
      // Issued documents are read-only and never reach this branch.
      const pc = String(x.priceCurrency ?? "").toUpperCase();
      if (!isEd || !x.productId || !pc || pc === dcu) return base;
      const raw = kind === "sales" ? Number(x.salePrice) : Number(x.costPrice);
      const t1 = pc === "SDG" ? 1 : fxBasis === "USD" ? fxRate : fxBasis === "AED" ? aedRate : rateOf(pc);
      const t2 = rateOf(dcu);
      const oldList = Number(x.listPrice);
      if (!(raw > 0) || !t1 || !t2 || !(oldList > 0)) return base;
      const newList = r2(raw * (t1 / t2));
      const factor = newList / oldList;
      if (!(factor > 0) || Math.abs(factor - 1) < 0.0001) return base;
      const newUnit = r2(Number(x.unitPrice) * factor);
      return { ...base, unitPrice: newUnit, listPrice: newList, priceCurrency: pc, origPrice: r2(newUnit / (t1 / t2)) };
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines.data, data?.row?.status]);
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (!row || !draft) return <Loading />;
  const status = row.status as string;
  const editable = kind === "sales" ? status === "draft" : docType === "quote" ? status !== "selected" : status === "draft";
  const canUpdate = can(resPerm(r, "update"));
  const reloadAll = () => { reload(); lines.reload(); };
  const sub = draft.reduce((s, x) => s + r2(Number(x.quantity) * Number(x.unitPrice)), 0);
  const taxable = Math.max(0, sub);
  const tax = kind === "sales" || docType === "order" ? r2((taxable * Number(head.taxRate || 0)) / 100) : 0;
  const total = r2(taxable + tax);
  const party = kind === "sales" ? { res: "customers", key: "customerId" } : { res: "suppliers", key: "supplierId" };
  const partyName = data.refs[party.key]?.[row[party.key]];
  const go = async (label: string, name: string, body: any, then?: (x: any) => void) => { const x = await run(() => act(name, body), label); if (x) { then ? then(x) : reloadAll(); } };
  const trans = (to: string, label: string) => go(label, "doc.transition", { resource, id, to });
  const submitAppr = () => go(t("Submitted", "تم الإرسال"), "approval.submit", { entityType: APPROVAL[resource], id });
  const saveLines = () => go(t("Lines saved", "تم حفظ البنود"), "doc.saveLines", { kind, docType, docId: id, lines: draft, header: { discountAmount: 0, taxRate: kind === "sales" ? 0 : head.taxRate } });
  const dirty = JSON.stringify(draft) !== JSON.stringify(lines.data.rows.map((x: any) => ({ id: x.id, productId: x.productId, description: x.description, quantity: x.quantity, unitPrice: x.unitPrice, discountPct: 0, receivedQty: x.receivedQty, trackSerial: x.trackSerial, listPrice: x.listPrice, priceCurrency: x.priceCurrency }))) || Number(head.discountAmount) !== Number(row.discountAmount ?? 0) || Number(head.taxRate) !== Number(row.taxRate ?? 0);

  const A: React.ReactNode[] = [];
  const btn = (k: string, label: string, fn: () => void, cls = "btn-primary") => A.push(<button key={k} className={`btn btn-sm ${cls}`} disabled={busy} onClick={fn}>{label}</button>);
  if (resource === "quotes") {
    if (["draft", "rejected"].includes(status) && canUpdate) btn("s", t("Submit for approval", "إرسال للاعتماد"), submitAppr);
    if (status === "approved" && canUpdate) btn("snt", t("Mark as sent", "تحديد كمرسل"), () => trans("sent", t("Updated", "تم التحديث")));
    if (status === "sent" && canUpdate) { btn("acc", t("Accepted", "تم القبول"), () => trans("accepted", t("Updated", "تم التحديث"))); btn("rej", t("Rejected", "مرفوض"), () => trans("rejected", t("Updated", "تم التحديث")), "btn-danger"); }
    if (["approved", "sent", "accepted"].includes(status) && can("sales.create")) btn("cv", t("Convert to sales order", "تحويل إلى طلب بيع"), () => go(t("Order created", "تم إنشاء الطلب"), "quote.convert", { id }, (x) => router.push(`/r/sales_orders/${x.id}`)));
    if (!["converted", "rejected", "expired"].includes(status) && can("sales.create")) btn("pfq", t("Proforma invoice", "فاتورة مبدئية"), () => go(t("Proforma created", "تم إنشاء الفاتورة المبدئية"), "quote.toProforma", { id }, (x) => router.push(`/r/proforma_invoices/${x.id}`)), "btn");
  }
  if (resource === "sales_orders") {
    if (status === "draft" && canUpdate) { btn("c", t("Confirm order", "تأكيد الطلب"), () => trans("confirmed", t("Confirmed", "تم التأكيد"))); }
    if (["confirmed", "in_progress", "completed"].includes(status) && can("sales.create")) { btn("inv", t("Create invoice", "إنشاء فاتورة"), () => go(t("Invoice created", "تم إنشاء الفاتورة"), "order.toInvoice", { id }, (x) => router.push(`/r/invoices/${x.id}`))); btn("pb", t("Progress billing %", "فاتورة دفعة %"), () => setModal("pct"), "btn"); }
    if (["draft", "confirmed", "in_progress", "completed"].includes(status) && can("sales.create")) btn("pf", t("Proforma invoice", "فاتورة مبدئية"), () => go(t("Proforma created", "تم إنشاء الفاتورة المبدئية"), "order.toProforma", { id }, (x) => router.push(`/r/proforma_invoices/${x.id}`)), "btn");
    if (status === "confirmed" && canUpdate) btn("ip", t("Start execution", "بدء التنفيذ"), () => trans("in_progress", t("Updated", "تم التحديث")), "btn");
    if (status === "in_progress" && canUpdate) btn("cp", t("Mark completed", "تحديد كمكتمل"), () => trans("completed", t("Updated", "تم التحديث")), "btn");
    if (["draft", "confirmed"].includes(status) && canUpdate) btn("cx", t("Cancel order", "إلغاء الطلب"), () => trans("cancelled", t("Cancelled", "تم الإلغاء")), "btn-danger");
  }
  const outstanding = r2((row.total ?? 0) - (row.paidAmount ?? 0));
  if (resource === "invoices") {
    if (status === "draft" && canUpdate) btn("is", t("Issue invoice", "إصدار الفاتورة"), () => go(t("Invoice issued & posted to ledger", "تم إصدار الفاتورة وترحيلها"), "invoice.issue", { id }));
    if (status === "draft" && can("sales.create")) btn("pf", t("Create proforma", "إنشاء فاتورة مبدئية"), () => go(t("Proforma created", "تم إنشاء الفاتورة المبدئية"), "invoice.toProforma", { id }, (x) => router.push(`/r/proforma_invoices/${x.id}`)), "btn");
    if (["issued", "partial"].includes(status) && can("finance.create")) btn("pay", t("Record payment", "تسجيل دفعة"), () => setModal("pay"));
    if (status === "issued" && row.paidAmount === 0 && can("sales.approve")) btn("vd", t("Void", "إلغاء الفاتورة"), () => setModal("void"), "btn-danger");
  }
  if (resource === "proforma_invoices") {
    if (status === "draft" && canUpdate) btn("pfi", t("Issue proforma", "اعتماد المبدئية"), () => go(t("Proforma issued", "تم اعتماد الفاتورة المبدئية"), "proforma.issue", { id }));
    if (status === "issued" && can("sales.approve")) btn("pfv", t("Void proforma", "إلغاء المبدئية"), () => go(t("Proforma voided", "تم إلغاء الفاتورة المبدئية"), "proforma.void", { id }), "btn-danger");
  }
  if (resource === "purchase_requests") {
    if (["draft", "rejected"].includes(status) && canUpdate) btn("s", t("Submit for approval", "إرسال للاعتماد"), submitAppr);
    if (status === "approved" && can("procurement.create")) btn("po", t("Create PO (no quote)", "إنشاء أمر شراء مباشر"), () => setModal("po"), "btn");
    if (can("procurement.create")) btn("aq", "+ " + t("Supplier quote", "عرض مورد"), () => setModal("sq"), "btn");
    if (["draft", "approved"].includes(status) && canUpdate) btn("cx", t("Cancel", "إلغاء"), () => trans("cancelled", t("Cancelled", "تم الإلغاء")), "btn-danger");
  }
  if (resource === "supplier_quotes" && status === "received" && canUpdate) btn("sel", t("Select this quote", "اختيار هذا العرض"), () => go(t("Selected", "تم الاختيار"), "supplierQuote.select", { id }));
  if (resource === "purchase_orders") {
    if (["draft", "rejected"].includes(status) && canUpdate) btn("s", t("Submit for approval", "إرسال للاعتماد"), submitAppr);
    if (status === "approved" && canUpdate) btn("snt", t("Mark as sent", "تحديد كمرسل"), () => trans("sent", t("Updated", "تم التحديث")), "btn");
    if (["approved", "sent", "partial"].includes(status) && canUpdate) btn("rcv", "📦 " + t("Receive goods", "استلام بضائع"), () => setModal("rcv"));
    if (["approved", "sent", "partial", "received"].includes(status) && can("procurement.create")) btn("sinv", t("Supplier invoice", "فاتورة المورد"), () => setModal("sinv"), "btn");
    if (["draft", "approved", "sent"].includes(status) && canUpdate) btn("cx", t("Cancel", "إلغاء"), () => trans("cancelled", t("Cancelled", "تم الإلغاء")), "btn-danger");
  }

  const PRINT_TITLES: Record<string, [string, string]> = {
    proforma_invoices: ["PROFORMA INVOICE", "فاتورة مبدئية"],
    invoices: ["SALES INVOICE", "فاتورة بيع"],
    quotes: ["QUOTATION", "عرض سعر"],
    sales_orders: ["SALES ORDER", "طلب بيع"],
    purchase_orders: ["PURCHASE ORDER", "أمر شراء"],
    supplier_invoices: ["SUPPLIER INVOICE", "فاتورة مورد"],
    purchase_requests: ["PURCHASE REQUEST", "طلب شراء"],
  };
  const [ptEn, ptAr] = PRINT_TITLES[resource] || ["", l(r.singular)];
  const printDate = row.issueDate || row.orderDate || row.receiptDate || (row.createdAt ? String(row.createdAt).slice(0, 10) : "");
  const printDue = row.dueDate || row.validUntil || "";
  const printDueLabel = resource === "invoices" ? t("Due date", "تاريخ الاستحقاق") : t("Valid until", "صالح حتى");
  const printTotal = Number(row.total) || 0;
  const showPrintDisc = false; // no discounts in this business
  const printNotes = String(row.notes ?? "").replace(/\[[A-Z0-9]+\]\s*/g, "").trim();
  const billName = row.walkinName || (String(partyRow?.code ?? "").startsWith("WALKIN") ? t("Cash customer", "عميل نقدي") : partyRow?.name || partyName);
  // --- Sudanese-style print template variables ---
  const isProformaPrint = resource === "proforma_invoices";
  const isInvoicePrint = resource === "invoices";
  const docTitleAr = isProformaPrint ? t("Proforma invoice", "فاتورة مبدئية")
    : isInvoicePrint ? (status === "draft" ? t("Draft invoice", "مسودة فاتورة") : t("Final invoice", "فاتورة نهائية")) : ptAr;
  const docTitleEn = isProformaPrint ? "PROFORMA INVOICE"
    : isInvoicePrint ? (status === "draft" ? "DRAFT INVOICE" : "FINAL INVOICE") : ptEn;
  const branchPrint = row.branchId ? (data.refs?.branchId?.[row.branchId] ?? "") : "";
  const printLines = lines.data?.rows ?? [];
  const printSub = Number(row.subtotal) || r2(printLines.reduce((acc: number, x: any) => acc + Number(x.lineTotal || 0), 0)) || printTotal;
  const discAmtPrint = Number(row.discountAmount || 0);
  const taxablePrint = Math.max(0, r2(printSub - discAmtPrint));
  const hasTaxPrint = Number(row.taxAmount) > 0;
  const taxPctPrint = Number(row.taxRate) > 0 ? n(row.taxRate, Number(row.taxRate) % 1 ? 2 : 0) : "";
  const partyAddr = !row.walkinName ? [partyRow?.address, partyRow?.city].filter(Boolean).join(" · ") : "";
  const partyContact = row.walkinName ? (row.walkinPhone ?? "") : [partyRow?.phone, partyRow?.email].filter(Boolean).join(" · ");
  const companyLines = [companyAddress, [companyPhone, companyEmail, companyWebsite].filter(Boolean).join(" · ")].filter(Boolean);
  const printColWidths = showPrintDisc ? [5, 36, 9, 9, 16, 8, 17] : [5, 42, 10, 10, 17, 16];
  // --- Sample-method print v3 helpers (structure only, Rateena data) ---
  const AR_NUM = ["١", "٢", "٣", "٤", "٥", "٦", "٧", "٨"];
  const fmtPrintDate = (d: any) => { const sm = String(d ?? "").slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/); return sm ? `${sm[3]}/${sm[2]}/${sm[1]}` : (String(d ?? "").slice(0, 10) || "—"); };
  const fmtNum = (v: any) => n(Number(v) || 0, Number(v) % 1 ? 2 : 0);
  const currCode = String(currency || "").toUpperCase();
  const currFull = currCode === "SDG" ? t("Sudanese pound - SDG", "جنيه سوداني - SDG") : currCode === "USD" ? t("US dollar - USD", "دولار أمريكي - USD") : currCode === "AED" ? t("UAE dirham - AED", "درهم إماراتي - AED") : currCode;
  const thirdMetaLabel = !isProformaPrint && printDue ? printDueLabel : t("Currency", "العملة");
  const thirdMetaValue = !isProformaPrint && printDue ? fmtPrintDate(printDue) : currFull;
  const projPrint = row.projectId ? (data.refs?.projectId?.[row.projectId] ?? "") : "";
  const phoneOnly = row.walkinName ? String(row.walkinPhone ?? "") : String(partyRow?.phone ?? "");
  const partyFields = [
    { label: kind === "purchase" ? t("Supplier name", "اسم المورد") : t("Customer name", "اسم العميل"), value: billName },
    { label: t("Phone", "رقم الهاتف"), value: phoneOnly },
    { label: t("Address", "العنوان"), value: partyAddr },
    { label: t("Project name", "اسم المشروع"), value: projPrint },
  ].filter((f) => f.value);
  const termsList: string[] = isProformaPrint ? [
    t("This is a proforma invoice, not a cash receipt.", "هذه الفاتورة مبدئية وليست إيصال استلام نقدية."),
    row.validUntil ? t(`Prices are valid until ${fmtPrintDate(row.validUntil)}.`, `الأسعار صالحة حتى ${fmtPrintDate(row.validUntil)}.`) : t("Prices are valid for 7 days from the issue date.", "الأسعار صالحة لمدة 7 أيام من تاريخ الإصدار."),
    t("Project execution begins after the offer is approved and the down payment is agreed.", "يبدأ تنفيذ المشروع بعد اعتماد العرض والاتفاق على الدفعة المقدمة."),
    t("Warranty is per the manufacturer's terms for each device.", "الضمان حسب شروط الشركة المصنعة لكل جهاز."),
    t("The delivery date is set after the order is confirmed.", "يتم تحديد موعد التسليم بعد تأكيد الطلب."),
  ] : isInvoicePrint && status !== "draft" ? [
    t("This is the final invoice for the items and services above.", "هذه الفاتورة هي المستند النهائي للأصناف والخدمات أعلاه."),
    t("Please settle the outstanding amount on delivery unless otherwise agreed.", "يرجى سداد المبلغ المتبقّي عند الاستلام ما لم يُتفق على خلاف ذلك."),
    t("Warranty is per the manufacturer's terms for each device.", "الضمان حسب شروط الشركة المصنعة لكل جهاز."),
    t("Delivery date is by agreement after order confirmation.", "موعد التسليم بالاتفاق بعد تأكيد الطلب."),
  ] : ((row as any).terms ? [String((row as any).terms)] : []);
  const tabs = [{ key: "lines", label: t("Line items", "البنود") }, { key: "details", label: t("Details", "التفاصيل") },
    ...(resource === "invoices" ? [{ key: "payments", label: t("Payments", "المدفوعات") }] : []),
    ...(resource === "purchase_requests" ? [{ key: "compare", label: t("Compare quotes", "مقارنة العروض") }] : []),
    ...(resource === "purchase_orders" ? [{ key: "grn", label: t("Receipts", "الاستلامات") }, { key: "sinv", label: t("Invoices", "الفواتير") }] : []),
    { key: "docs", label: t("Documents", "المستندات") }, { key: "history", label: t("History", "السجل") }];
  return (
    <>
      <div className="no-print"><PageHeader
        back={<Link href={`/r/${resource}`} className="text-[13px] text-muted hover:text-txt">{l(r.title)} ‹</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{row.number} <Badge v={status} />{row.shippingStatus && resource === "purchase_orders" && <Badge v={row.shippingStatus} tone="purple" />}</span>}
        subtitle={<>{partyName && <Link href={`/r/${party.res}/${row[party.key]}`} className="text-info hover:underline">{partyName}</Link>}</>}
        actions={<>{A}<button className="btn btn-sm" onClick={() => window.print()}><Icon name="Printer" size={15} />{t("Print / PDF", "طباعة / PDF")}</button>{canUpdate && ["draft", "received"].includes(status) && <button className="btn btn-sm" onClick={() => setEdit(true)}><Icon name="Pencil" size={15} />{t("Edit", "تعديل")}</button>}{can(resPerm(r, "delete")) && status === "draft" && <button className="btn btn-sm btn-danger" onClick={() => setDel(true)}><Icon name="Trash2" size={15} /></button>}</>}
      /></div>
      {resource === "proforma_invoices" && (
        <div className="no-print mb-4 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
          {t("Preliminary document — amounts are estimates and it is not posted to the ledger. Use the final invoice for accounting.", "مستند مبدئي — المبالغ تقديرية ولا يُقيَّد محاسبيًا. للقيود المحاسبية استخدم الفاتورة النهائية.")}
        </div>
      )}
      <div className="hidden print:block mb-5" dir="rtl" lang="ar">
        <div className="px-6 py-4 flex items-start justify-between gap-6" style={{ background: "#1d3a5f", printColorAdjust: "exact" }}>
          <div className="text-white">
            <div className="text-[22px] font-extrabold leading-tight">{trading || company}</div>
            <div className="text-[11px] mt-0.5" style={{ color: "#d4af37" }}>{t("Solar energy • Engineering • Services", "للطاقة الشمسية • الهندسة • الخدمات")}</div>
          </div>
          <div className="text-white text-end" dir="ltr">
            <div className="text-[19px] font-extrabold leading-tight tracking-wide">{company}</div>
            <div className="text-[10px] tracking-[.14em] mt-0.5" style={{ color: "#cbd5e1" }}>SOLAR ENERGY • ENGINEERING • SERVICES</div>
          </div>
        </div>
        <div style={{ height: 5, background: "#c9a227", printColorAdjust: "exact" }} />
        <div className="flex items-end justify-between gap-6 mt-5 px-2">
          <div className="text-[29px] font-extrabold leading-none" style={{ color: "#1d3a5f" }}>{docTitleAr}</div>
          <div className="text-[16px] font-extrabold tracking-wide" dir="ltr" style={{ color: "#1d3a5f" }}>{docTitleEn}</div>
        </div>
        <div className="mt-4 mx-2 rounded-lg px-4 py-3 flex text-center" style={{ background: "#eef2f7", printColorAdjust: "exact" }}>
          <div className="flex-1">
            <div className="text-[11px] text-neutral-500">{isInvoicePrint || isProformaPrint ? t("Invoice number", "رقم الفاتورة") : t("Document number", "رقم المستند")}</div>
            <div className="text-[15px] font-extrabold tabular-nums mt-0.5" dir="ltr" style={{ color: "#1d3a5f" }}>{row.number}</div>
          </div>
          <div className="flex-1">
            <div className="text-[11px] text-neutral-500">{t("Issue date", "تاريخ الإصدار")}</div>
            <div className="text-[15px] font-extrabold tabular-nums mt-0.5" style={{ color: "#1d3a5f" }}>{fmtPrintDate(printDate)}</div>
          </div>
          <div className="flex-1">
            <div className="text-[11px] text-neutral-500">{thirdMetaLabel}</div>
            <div className="text-[15px] font-extrabold mt-0.5" style={{ color: "#1d3a5f" }}>{thirdMetaValue}</div>
          </div>
        </div>
        <div className="mt-6 px-2">
          <div className="text-[17px] font-extrabold pb-1" style={{ color: "#1d3a5f", borderBottom: "2px solid #c9a227" }}>{kind === "purchase" ? t("Supplier details", "بيانات المورد") : t("Customer details", "بيانات العميل")}</div>
          <div className="grid grid-cols-2 gap-x-10 gap-y-3 mt-3">
            {partyFields.map((pf: any) => (
              <div key={pf.label}>
                <div className="text-[11px] text-neutral-500">{pf.label}</div>
                <div className="text-[14px] font-semibold pb-1" style={{ color: "#1f2937", borderBottom: "1px solid #d9dee6" }}>{pf.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="no-print"><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>
      {tab === "lines" && (
        <div className="hidden print:block px-2" dir="rtl" lang="ar">
          <div className="text-[17px] font-extrabold pb-1" style={{ color: "#1d3a5f", borderBottom: "2px solid #c9a227" }}>{kind === "purchase" ? t("Items details", "تفاصيل الأصناف") : t("Items & services details", "تفاصيل الأصناف والخدمات")}</div>
          <table className="w-full mt-3" style={{ borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", fontVariantNumeric: "tabular-nums" }}>
            <colgroup><col style={{ width: "18%" }} /><col style={{ width: "12%" }} /><col style={{ width: "20%" }} /><col style={{ width: "50%" }} /></colgroup>
            <thead>
              <tr style={{ color: "#fff", fontSize: 12.5 }}>
                <th style={{ background: "#1d3a5f", padding: "10px 12px", fontWeight: 700, textAlign: "start", borderTopRightRadius: 8, printColorAdjust: "exact" }}>{t("Total", "الإجمالي")}</th>
                <th style={{ background: "#1d3a5f", padding: "10px 12px", fontWeight: 700, textAlign: "center", printColorAdjust: "exact" }}>{t("Qty", "الكمية")}</th>
                <th style={{ background: "#1d3a5f", padding: "10px 12px", fontWeight: 700, textAlign: "start", printColorAdjust: "exact" }}>{t("Unit price", "سعر الوحدة")}</th>
                <th style={{ background: "#1d3a5f", padding: "10px 12px", fontWeight: 700, textAlign: "start", borderTopLeftRadius: 8, printColorAdjust: "exact" }}>{t("Description", "البيان")}</th>
              </tr>
            </thead>
            <tbody>
              {printLines.map((x: any, i: number) => (
                <tr key={x.id} style={{ background: i % 2 ? "#f2f5f9" : "#ffffff", printColorAdjust: "exact" }}>
                  <td style={{ padding: "9px 12px", textAlign: "start", fontWeight: 700, fontSize: 13, borderBottom: "1px solid #e5e9f0" }}>{fmtNum(x.lineTotal)}</td>
                  <td style={{ padding: "9px 12px", textAlign: "center", fontSize: 13, borderBottom: "1px solid #e5e9f0" }}>{fmtNum(x.quantity)}</td>
                  <td style={{ padding: "9px 12px", textAlign: "start", fontSize: 13, borderBottom: "1px solid #e5e9f0" }}>{fmtNum(x.unitPrice)}</td>
                  <td style={{ padding: "9px 12px", textAlign: "start", fontSize: 13, borderBottom: "1px solid #e5e9f0" }}>{x.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-start mt-4">
            <div className="rounded-lg px-4 py-3" style={{ width: "46%", background: "#eef2f7", printColorAdjust: "exact" }}>
              <div className="text-[11.5px] text-neutral-500">{t("Items total", "إجمالي الأصناف")}</div>
              <div className="text-[19px] font-extrabold tabular-nums mt-0.5" style={{ color: "#1d3a5f" }}>{fmtNum(printSub)}</div>
              {isInvoicePrint && status !== "draft" && <>
                <div className="flex justify-between items-center mt-2 pt-2 text-[12.5px]" style={{ borderTop: "1px solid #d9dee6" }}><span className="text-neutral-500">{t("Paid", "المدفوع")}</span><b className="tabular-nums" style={{ color: "#1d7313" }}>{fmtNum(row.paidAmount)}</b></div>
                <div className="flex justify-between items-center mt-1 text-[12.5px]"><span className="text-neutral-500">{t("Outstanding", "المتبقّي")}</span><b className="tabular-nums text-red-600">{fmtNum(outstanding)}</b></div>
              </>}
            </div>
          </div>
          <div className="mt-3 rounded-md flex items-center justify-between px-5 py-3.5 text-white" style={{ background: "#1d3a5f", printColorAdjust: "exact" }}>
            <b className="text-[16px]">{t("Final total", "الإجمالي النهائي")}</b>
            <b className="text-[20px] tabular-nums" dir="ltr">{fmtNum(printTotal)} {currency}</b>
          </div>
          {termsList.length > 0 && (
            <div className="mt-6">
              <div className="text-[17px] font-extrabold pb-1" style={{ color: "#1d3a5f", borderBottom: "2px solid #c9a227" }}>{t("Terms & conditions", "الشروط والأحكام")}</div>
              <div className="mt-2.5 space-y-1 text-[12px] leading-relaxed text-neutral-700">
                {termsList.map((tm: string, i: number) => <div key={i}>{AR_NUM[i]}. {tm}</div>)}
                {printNotes && <div>{AR_NUM[termsList.length]}. {printNotes}</div>}
              </div>
            </div>
          )}
          {!termsList.length && printNotes && (
            <div className="mt-6 text-[12px] leading-relaxed text-neutral-700"><b style={{ color: "#1d3a5f" }}>{t("Notes", "ملاحظات")}:</b> {printNotes}</div>
          )}
          <div className="flex justify-between mt-10 px-4 text-[12px]" style={{ color: "#374151" }}>
            <div style={{ width: "34%" }}>
              <div>{t("Prepared by", "إعداد")}</div>
              <div className="mt-6" style={{ borderBottom: "2px dotted #6b7280" }} />
            </div>
            <div style={{ width: "34%" }}>
              <div>{kind === "purchase" ? t("Supplier signature", "توقيع المورد") : isProformaPrint ? t("Customer approval", "اعتماد العميل") : t("Customer signature", "توقيع العميل")}</div>
              <div className="mt-6" style={{ borderBottom: "2px dotted #6b7280" }} />
            </div>
          </div>
          <div className="mt-10 px-5 py-3 flex items-center justify-between text-white text-[11px]" style={{ background: "#1d3a5f", printColorAdjust: "exact" }}>
            <span>{trading || company}</span>
            {(companyPhone || companyEmail) && <span dir="auto" style={{ color: "#cbd5e1" }}>{[companyPhone, companyEmail].filter(Boolean).join(" · ")}</span>}
            <span dir="ltr">{company}</span>
          </div>
        </div>
      )}
            {tab === "details" && <div className="card card-pad anim-up"><dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4">{r.fields.filter((f) => f.k !== "discountAmount" && f.k !== "taxNumber" && f.k !== "taxRate").map((f) => <div key={f.k}><dt className="text-[12px] font-semibold text-muted mb-0.5">{l(f.l)}</dt><dd><Cell f={f} row={row} refs={data.refs} /></dd></div>)}</dl></div>}
      {tab === "payments" && <ResourceList resource="payments" fixed={{ invoiceId: id }} compact onChanged={reload} />}
      {tab === "compare" && <Compare id={id} onChanged={reloadAll} />}
      {tab === "grn" && <ResourceList resource="goods_receipts" fixed={{ orderId: id }} compact />}
      {tab === "sinv" && <ResourceList resource="supplier_invoices" fixed={{ orderId: id }} compact />}
      {tab === "docs" && <div className="card"><DocumentsPanel entityType={resource} entityId={id} /></div>}
      {tab === "history" && <div className="card card-pad"><History entity={resource} id={id} /></div>}

      <Modal open={edit} onClose={() => setEdit(false)} wide title={`${t("Edit", "تعديل")} — ${l(r.singular)}`}><ResourceForm resource={resource} row={row} onCancel={() => setEdit(false)} onSaved={() => { setEdit(false); reloadAll(); }} /></Modal>
      <Confirm open={del} text={t("Delete this document?", "حذف هذا المستند؟")} onNo={() => setDel(false)} onYes={async () => { setDel(false); if (await run(() => call(`/api/r/${resource}/${id}`, "DELETE"), t("Deleted", "تم الحذف"))) router.push(`/r/${resource}`); }} />
      <Confirm open={modal === "void"} text={t("Void this invoice? A reversing journal entry will be posted.", "إلغاء هذه الفاتورة؟ سيتم ترحيل قيد عكسي.")} onNo={() => setModal(null)} onYes={() => { setModal(null); go(t("Voided", "تم الإلغاء"), "invoice.void", { id }); }} />
      {modal === "pay" && <PaymentModal open onClose={() => setModal(null)} direction="in" target={{ id, number: row.number, outstanding }} onDone={reloadAll} />}
      {modal === "rcv" && <ReceiveModal po={row} lines={lines.data.rows} onClose={() => setModal(null)} onDone={reloadAll} />}
      <Modal open={modal === "pct"} onClose={() => setModal(null)} title={t("Progress billing", "فوترة دفعة")} footer={<><button className="btn" onClick={() => setModal(null)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" onClick={() => { setModal(null); go(t("Invoice created", "تم إنشاء الفاتورة"), "order.toInvoice", { id, percent: pct }, (x) => router.push(`/r/invoices/${x.id}`)); }}>{t("Create invoice", "إنشاء فاتورة")}</button></>}>
        <Field label={t("Percentage of the order value to invoice", "نسبة الفاتورة من قيمة الطلب")}><input className="inp" type="number" min="1" max="100" value={pct} onChange={(e) => setPct(e.target.value)} /></Field>
      </Modal>
      <Modal open={modal === "po"} onClose={() => setModal(null)} title={t("Create purchase order", "إنشاء أمر شراء")} footer={<><button className="btn" onClick={() => setModal(null)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" onClick={() => { setModal(null); go(t("Purchase order created", "تم إنشاء أمر الشراء"), "po.fromRequest", { requestId: id, supplierId: newDoc?.supplierId }, (x) => router.push(`/r/purchase_orders/${x.id}`)); }}>{t("Create", "إنشاء")}</button></>}>
        <Field label={t("Supplier", "المورد")} req><RefSelect res="suppliers" value={newDoc?.supplierId} onChange={(v) => setNewDoc({ supplierId: v })} /></Field>
      </Modal>
      <Modal open={modal === "sq"} onClose={() => setModal(null)} wide title={t("New supplier quote", "عرض مورد جديد")}><ResourceForm resource="supplier_quotes" defaults={{ requestId: id }} onCancel={() => setModal(null)} onSaved={(x) => router.push(`/r/supplier_quotes/${x.id}`)} /></Modal>
      <Modal open={modal === "sinv"} onClose={() => setModal(null)} wide title={t("New supplier invoice", "فاتورة مورد جديدة")}><ResourceForm resource="supplier_invoices" defaults={{ supplierId: row.supplierId, orderId: id, projectId: row.projectId, subtotal: row.subtotal, taxAmount: row.taxAmount }} onCancel={() => setModal(null)} onSaved={(x) => router.push(`/r/supplier_invoices/${x.id}`)} /></Modal>
    </>
  );
}

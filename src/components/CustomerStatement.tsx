"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { Empty, ErrorBox, Field, Loading, PageHeader, useFetch } from "@/components/ui";

/**
 * Customer account statement: chronological ledger (invoices debit / payments
 * credit) with running balance, opening balance, totals, overdue and credit
 * limit usage. Data from /api/customer-statement.
 */
export function CustomerStatement({ id }: { id: number }) {
  const { t, money, can, dt } = useApp();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const qs = new URLSearchParams({ customerId: String(id) });
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const { data, error, loading, reload } = useFetch(`/api/customer-statement?${qs.toString()}`, [from, to]);
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const cust = data.customer;
  const totals = data.totals;
  const limit = Number(cust.creditLimit) || 0;
  const usedPct = limit > 0 ? Math.min(100, Math.round((totals.outstanding / limit) * 100)) : 0;
  const canOpenInvoices = can("sales.read");

  return (
    <>
      <PageHeader
        back={<Link href={`/r/customers/${id}`} className="text-[13px] text-muted hover:text-txt">{t("Customer", "العميل")} ‹</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{t("Account statement", "كشف حساب")} — {cust.name} <span className="text-muted text-[15px] font-normal">({cust.code})</span></span>}
        actions={<button className="btn btn-sm" onClick={() => window.print()}><Icon name="Printer" size={15} />{t("Print", "طباعة")}</button>}
      />

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-3 mb-4">
        <div className="card card-pad !py-3">
          <div className="text-[12px] text-muted">{t("Outstanding balance", "الرصيد المستحق")}</div>
          <div className="text-[18px] font-extrabold mt-0.5">{money(totals.outstanding)}</div>
        </div>
        <div className="card card-pad !py-3">
          <div className="text-[12px] text-muted">{t("Overdue", "المتأخر")}</div>
          <div className={`text-[18px] font-extrabold mt-0.5 ${totals.overdue > 0 ? "text-bad" : ""}`}>{money(totals.overdue)}</div>
        </div>
        <div className="card card-pad !py-3">
          <div className="text-[12px] text-muted">{limit > 0 ? t("Credit limit", "حد الائتمان") : t("Credit limit", "حد الائتمان")}</div>
          <div className="text-[18px] font-extrabold mt-0.5">{limit > 0 ? `${money(limit)} · ${usedPct}%` : t("Unlimited", "بدون حد")}</div>
          {limit > 0 && <div className="h-1.5 rounded bg-soft mt-2 overflow-hidden"><div className={`h-full ${usedPct >= 100 ? "bg-bad" : usedPct >= 80 ? "bg-amber-400" : "bg-sun-500"}`} style={{ width: `${usedPct}%` }} /></div>}
        </div>
        <div className="card card-pad !py-3">
          <div className="text-[12px] text-muted">{t("In period: invoiced / paid", "في الفترة: فوترة / سداد")}</div>
          <div className="text-[15px] font-bold mt-1">{money(totals.invoiced)} / {money(totals.paid)}</div>
        </div>
      </div>

      <div className="card card-pad mb-4 anim-up no-print">
        <div className="grid sm:grid-cols-[200px_200px_auto] gap-3 items-end">
          <Field label={t("From", "من")}><input className="inp" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label={t("To", "إلى")}><input className="inp" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <button className="btn" onClick={() => { setFrom(""); setTo(""); }}>{t("All period", "كل الفترة")}</button>
        </div>
      </div>

      <div className="card card-pad anim-up">
        {data.entries.length === 0 ? (
          <Empty text={t("No invoices or payments in this period.", "لا فواتير ولا دفعات في هذه الفترة.")} />
        ) : (
          <div className="overflow-x-auto print:overflow-visible">
            <table className="tbl w-full print:min-w-0">
              <thead><tr><th>{t("Date", "التاريخ")}</th><th>{t("Document", "المستند")}</th><th>{t("Type", "النوع")}</th><th className="text-end">{t("Debit", "مدين")}</th><th className="text-end">{t("Credit", "دائن")}</th><th className="text-end">{t("Balance", "الرصيد")}</th></tr></thead>
              <tbody>
                {data.opening !== 0 && (
                  <tr><td colSpan={3} className="text-muted font-semibold">{t("Opening balance", "رصيد افتتاحي")}</td><td /><td /><td className="num font-semibold">{money(data.opening)}</td></tr>
                )}
                {data.entries.map((e: any, i: number) => (
                  <tr key={i}>
                    <td>{dt(e.date)}</td>
                    <td className="font-semibold">
                      {e.kind === "invoice" && canOpenInvoices && e.linkId ? <Link className="text-info hover:underline" href={`/r/invoices/${e.linkId}`}>{e.ref}</Link> : e.ref}
                    </td>
                    <td>{e.kind === "invoice" ? t("Invoice", "فاتورة") : t("Payment received", "دفعة مستلمة")}</td>
                    <td className="num">{e.debit ? money(e.debit) : "—"}</td>
                    <td className="num">{e.credit ? money(e.credit) : "—"}</td>
                    <td className={`num font-bold ${e.balance > 0 ? "text-bad" : "text-green-700"}`}>{money(e.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="text-[12px] text-muted mt-3">{t("Balance = amount still owed by the customer (debit). Overdue = unpaid invoices past their due date.", "الرصيد = المبلغ المستحق على العميل (مدين). المتأخر = فواتير غير مسددة تجاوزت تاريخ استحقاقها.")}</div>
      </div>
    </>
  );
}

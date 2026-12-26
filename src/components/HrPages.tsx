"use client";
import { useState } from "react";
import { useApp } from "@/components/i18n";
import { act, Badge, Confirm, Empty, ErrorBox, Field, Loading, Modal, PageHeader, useFetch, useRun } from "@/components/ui";
import { RefSelect } from "@/components/FormFields";

function Slips({ runId }: { runId: number }) {
  const { t, money } = useApp();
  const { data, loading } = useFetch(`/api/payslips?runId=${runId}`);
  if (loading) return <Loading rows={3} />;
  return (
    <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Employee", "الموظف")}</th><th className="num">{t("Base", "الأساسي")}</th><th className="num">{t("Allowances", "البدلات")}</th><th className="num">{t("Commissions", "العمولات")}</th><th className="num">{t("Bonuses", "المكافآت")}</th><th className="num">{t("Deductions", "الخصومات")}</th><th className="num">{t("Absence", "الغياب")}</th><th className="num">{t("Net", "الصافي")}</th></tr></thead>
      <tbody>{data.rows.map((s: any) => <tr key={s.id}><td className="font-semibold">{s.name} <span className="text-xs text-muted">{s.code}</span></td><td className="num">{money(s.baseSalary)}</td><td className="num">{money(s.allowances)}</td><td className="num">{money(s.commissions)}</td><td className="num">{money(s.bonuses)}</td><td className="num text-bad">{money(s.deductions)}</td><td className="num text-bad">{money(s.absenceDeduction)}</td><td className="num font-bold">{money(s.net)}</td></tr>)}</tbody></table></div>
  );
}

export function PayrollPage() {
  const { t, money, can } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch("/api/r/payroll_runs?pageSize=60&sort=period&dir=desc");
  const [open, setOpen] = useState<number | null>(null);
  const [gen, setGen] = useState(false);
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [pay, setPay] = useState<number | null>(null);
  const [acc, setAcc] = useState<number | null>(null);
  const [del, setDel] = useState<number | null>(null);
  return (
    <>
      <PageHeader title={t("Payroll", "الرواتب")} subtitle={t("Salaries, allowances, approved commissions, bonuses and deductions (including absence) are calculated per period.", "تُحسب الرواتب والبدلات والعمولات المعتمدة والمكافآت والخصومات (والغياب) لكل فترة.")}
        actions={can("hr.create") && <button className="btn btn-primary" onClick={() => setGen(true)}>+ {t("Generate payroll", "إنشاء مسير رواتب")}</button>} />
      {error ? <ErrorBox msg={error} retry={reload} /> : loading && !data ? <Loading /> : !data?.rows.length ? <div className="card"><Empty text={t("No payroll runs yet", "لا توجد مسيرات رواتب بعد")} /></div> : (
        <div className="space-y-3">{data.rows.map((r: any) => (
          <div key={r.id} className="card anim-up">
            <div className="p-4 flex flex-wrap items-center gap-3">
              <button className="font-bold text-lg tabular-nums" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? "▾" : "▸"} {r.period}</button><Badge v={r.status} />
              <div className="ms-auto flex flex-wrap items-center gap-4 text-sm"><span>{t("Gross", "الإجمالي")} <b className="tabular-nums">{money(r.totalGross)}</b></span><span>{t("Deductions", "الخصومات")} <b className="tabular-nums text-bad">{money(r.totalDeductions)}</b></span><span>{t("Net", "الصافي")} <b className="tabular-nums text-ok">{money(r.totalNet)}</b></span></div>
              <div className="flex gap-2">
                {r.status === "draft" && can("hr.update") && <button className="btn btn-sm btn-primary" disabled={busy} onClick={async () => { if (await run(() => act("approval.submit", { entityType: "payroll_run", id: r.id }), t("Submitted for approval", "تم الإرسال للاعتماد"))) reload(); }}>{t("Submit for approval", "إرسال للاعتماد")}</button>}
                {r.status === "draft" && can("hr.delete") && <button className="btn btn-sm btn-danger" onClick={() => setDel(r.id)}>{t("Discard", "حذف")}</button>}
                {r.status === "approved" && can("hr.approve") && <button className="btn btn-sm btn-primary" onClick={() => setPay(r.id)}>{t("Pay salaries", "صرف الرواتب")}</button>}
              </div>
            </div>
            {open === r.id && <div className="border-t border-line anim-in"><Slips runId={r.id} /></div>}
          </div>))}</div>)}
      <Modal open={gen} onClose={() => setGen(false)} title={t("Generate payroll run", "إنشاء مسير رواتب")} footer={<><button className="btn" onClick={() => setGen(false)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" disabled={busy} onClick={async () => { if (await run(() => act("payroll.generate", { period }), t("Payroll generated", "تم إنشاء المسير"))) { setGen(false); reload(); } }}>{t("Generate", "إنشاء")}</button></>}>
        <Field label={t("Period (month)", "الفترة (الشهر)")}><input className="inp" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field></Modal>
      <Modal open={pay != null} onClose={() => setPay(null)} title={t("Pay salaries", "صرف الرواتب")} footer={<><button className="btn" onClick={() => setPay(null)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" disabled={busy || !acc} onClick={async () => { const id = pay; if (await run(() => act("payroll.pay", { id, accountId: acc }), t("Payroll paid & posted", "تم صرف الرواتب وترحيلها"))) { setPay(null); reload(); } }}>{t("Pay & post", "صرف وترحيل")}</button></>}>
        <Field label={t("Pay from (cash / bank account)", "الدفع من (صندوق / بنك)")} req><RefSelect res="accounts" value={acc} onChange={setAcc} /></Field></Modal>
      <Confirm open={del != null} text={t("Discard this draft payroll run?", "حذف مسير الرواتب هذا؟")} onNo={() => setDel(null)} onYes={async () => { const id = del; setDel(null); if (await run(() => act("payroll.discard", { id }), t("Discarded", "تم الحذف"))) reload(); }} />
    </>
  );
}

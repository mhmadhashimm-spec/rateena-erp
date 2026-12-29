"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { act, Badge, Empty, ErrorBox, Loading, Modal, PageHeader, Tabs, useFetch, useRun, Field } from "@/components/ui";

const SEV: Record<string, string> = { critical: "bg-bad", warning: "bg-amber-400", info: "bg-info" };

export function NotificationsPage() {
  const { t, lang, dt } = useApp();
  const { data, error, loading, reload } = useFetch("/api/notifications?limit=200&run=1");
  const { run } = useRun();
  const [sev, setSev] = useState<"all" | "unread" | "critical" | "warning" | "info">("all");
  const [q, setQ] = useState("");
  const allRows: any[] = data?.rows ?? [];
  const rows = allRows.filter((n: any) => {
    if (sev === "unread" ? n.isRead : sev !== "all" && n.severity !== sev) return false;
    const hay = `${n.title ?? ""} ${n.titleAr ?? ""} ${n.body ?? ""} ${n.bodyAr ?? ""}`.toLowerCase();
    return !q || hay.includes(q.toLowerCase());
  });
  const count = (f: (n: any) => boolean) => allRows.filter(f).length;
  return (
    <>
      <PageHeader title={t("Notifications", "الإشعارات")} subtitle={t("Automatic alerts: late projects, low/negative stock per warehouse, overdue & due-soon invoices, supplier payments, expiring warranties, tasks, waiting approvals, production delays & shortages, overdue purchase orders and maintenance. Each alert goes to the responsible team in its branch.", "تنبيهات تلقائية: المشاريع المتأخرة، المخزون المنخفض/السالب لكل مستودع، الفواتير المستحقة والقريبة، دفعات الموردين، الضمانات، المهام، الموافقات المعلقة، تأخر التصنيع ونقص خاماته، تأخر أوامر الشراء والصيانة. كل تنبيه يصل للفريق المسؤول في فرعه.")}
        actions={<><button className="btn" onClick={async () => { await run(() => act("automation.run"), t("Alerts refreshed", "تم تحديث التنبيهات")); reload(); }}>↻ {t("Run checks now", "تشغيل الفحص الآن")}</button><button className="btn" onClick={async () => { await act("notification.read", { all: true }); reload(); }}>{t("Mark all read", "تحديد الكل كمقروء")}</button></>} />
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {([["all", t("All", "الكل"), allRows.length], ["unread", t("Unread", "غير مقروء"), count((n) => !n.isRead)], ["critical", t("Critical", "حرجة"), count((n) => n.severity === "critical")], ["warning", t("Warnings", "تحذيرات"), count((n) => n.severity === "warning")], ["info", t("Info", "معلومات"), count((n) => n.severity === "info")]] as const).map(([k, label, c]) => (
          <button key={k} className={`btn btn-sm ${sev === k ? "btn-primary" : ""}`} onClick={() => setSev(k)}>{label} ({c})</button>
        ))}
        <div className="flex-1 min-w-44"><input className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search notifications…", "بحث في الإشعارات…")} /></div>
      </div>
      {error ? <ErrorBox msg={error} retry={reload} /> : loading && !data ? <Loading /> : !rows.length ? <div className="card"><Empty icon="Bell" text={allRows.length ? t("No notifications match this filter", "لا توجد إشعارات مطابقة لهذا الفلتر") : t("No notifications", "لا توجد إشعارات")} /></div> : (
        <div className="card divide-y divide-line anim-up">{rows.map((n: any) => (
          <div key={n.id} className={`flex gap-3 p-4 ${n.isRead ? "opacity-60" : ""}`}><i className={`mt-2 w-2.5 h-2.5 rounded-full shrink-0 ${SEV[n.severity] ?? "bg-info"}`} />
            <div className="flex-1 min-w-0"><div className="font-semibold">{lang === "ar" ? n.titleAr : n.title}</div>{(lang === "ar" ? n.bodyAr : n.body) && <div className="text-muted text-[13px]">{lang === "ar" ? n.bodyAr : n.body}</div>}<div className="text-xs text-muted mt-1">{dt(n.createdAt)}</div></div>
            {n.link && <Link className="btn btn-sm" href={n.link} onClick={() => act("notification.read", { id: n.id })}>{t("Open", "فتح")}</Link>}
            {!n.isRead && <button className="btn btn-sm" onClick={async () => { await act("notification.read", { id: n.id }); reload(); }}><Icon name="Check" size={15} /></button>}</div>))}</div>)}
    </>
  );
}

export function ApprovalsPage() {
  const { t, money, dt, w } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch("/api/approvals");
  const [tab, setTab] = useState("mine");
  const [dec, setDec] = useState<{ r: any; approve: boolean } | null>(null);
  const [comment, setComment] = useState("");
  const link: Record<string, string> = { purchase_order: "/r/purchase_orders/", purchase_request: "/r/purchase_requests/", expense: "/r/expenses/", leave_request: "/r/leave_requests/", quote: "/r/quotes/", payroll_run: "/hr/payroll?", commission: "/r/commissions/" };
  const list = data?.[tab] ?? [];
  const steps = (r: any) => (
    <div className="flex flex-wrap items-center gap-1.5 mt-2">{r.steps.map((s: any, i: number) => (
      <span key={i} className={`badge ${r.status === "approved" || i < r.currentStep ? "b-green" : i === r.currentStep && r.status === "pending" ? "b-amber" : r.status === "rejected" && i === r.currentStep ? "b-red" : "b-gray"}`}>{i + 1}. {s.label ?? s.role ?? `#${s.userId}`}</span>))}</div>
  );
  return (
    <>
      <PageHeader title={t("Approvals", "الموافقات")} subtitle={t("Multi-step approval workflows configured under Administration → Approval workflows.", "مسارات اعتماد متعددة المراحل تُضبط من الإدارة ← مسارات الموافقات.")} />
      <Tabs tabs={[{ key: "mine", label: `${t("Awaiting my approval", "بانتظار اعتمادي")} (${data?.mine.length ?? 0})` }, { key: "requested", label: t("My requests", "طلباتي") }, { key: "history", label: t("History", "السجل") }]} value={tab} onChange={setTab} />
      {error ? <ErrorBox msg={error} retry={reload} /> : loading && !data ? <Loading /> : !list.length ? <div className="card"><Empty icon="✓" /></div> : (
        <div className="space-y-3">{list.map((r: any) => (
          <div key={r.id} className="card card-pad anim-up">
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-60"><div className="font-bold">{r.title}</div><div className="text-muted text-[13px]">{w(r.entityType)} · {r.requesterName} · {dt(r.createdAt)}</div>{steps(r)}
                {r.history.length > 0 && <div className="mt-2 text-xs text-muted space-y-0.5">{r.history.map((h: any, i: number) => <div key={i}>{h.decision === "approved" ? "✓" : "✕"} {h.name}{h.comment ? `: ${h.comment}` : ""}</div>)}</div>}</div>
              <div className="text-end"><div className="text-xl font-bold tabular-nums">{money(r.amount)}</div><Badge v={r.status} /></div>
              <div className="flex gap-2 items-center">
                {link[r.entityType] && <Link className="btn btn-sm" href={link[r.entityType].endsWith("/") ? link[r.entityType] + r.entityId : link[r.entityType]}>{t("View", "عرض")}</Link>}
                {tab === "mine" && <><button className="btn btn-sm btn-primary" onClick={() => { setComment(""); setDec({ r, approve: true }); }}><Icon name="Check" size={15} />{t("Approve", "اعتماد")}</button><button className="btn btn-sm btn-danger" onClick={() => { setComment(""); setDec({ r, approve: false }); }}><Icon name="X" size={15} />{t("Reject", "رفض")}</button></>}
              </div>
            </div></div>))}</div>)}
      <Modal open={!!dec} onClose={() => setDec(null)} title={dec?.approve ? t("Approve request", "اعتماد الطلب") : t("Reject request", "رفض الطلب")} footer={<><button className="btn" onClick={() => setDec(null)}>{t("Cancel", "إلغاء")}</button><button className={`btn ${dec?.approve ? "btn-primary" : "btn-danger"}`} disabled={busy} onClick={async () => { if (await run(() => act("approval.decide", { requestId: dec!.r.id, approve: dec!.approve, comment }), t("Decision recorded", "تم تسجيل القرار"))) { setDec(null); reload(); } }}>{t("Confirm", "تأكيد")}</button></>}>
        <p className="mb-3 font-semibold">{dec?.r.title}</p><Field label={t("Comment (optional)", "تعليق (اختياري)")}><textarea className="inp" value={comment} onChange={(e) => setComment(e.target.value)} /></Field></Modal>
    </>
  );
}

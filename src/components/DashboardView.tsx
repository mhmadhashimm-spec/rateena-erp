"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useApp } from "@/components/i18n";
import { act, Badge, Modal, Progress, useRun } from "@/components/ui";
import { BarChart, Donut, LineChart, Sparkline } from "@/components/charts";
import { Icon } from "@/components/icons";

const WIDGETS = ["kpi", "finance", "billing", "projects", "sales", "inventory", "staff", "alerts"] as const;
const delta = (c: number, p: number) => (p ? ((c - p) / Math.abs(p)) * 100 : c ? 100 : null);

/* ---------- KPI icons (Lucide via vendored Icon set) ---------- */
const ico = {
  cash: <Icon name="Banknote" size={18} />,
  trend: <Icon name="TrendingUp" size={18} />,
  wallet: <Icon name="Wallet" size={18} />,
  receipt: <Icon name="ReceiptText" size={18} />,
  folder: <Icon name="Sun" size={18} />,
  clock: <Icon name="Clock" size={18} />,
  cart: <Icon name="ShoppingBag" size={18} />,
  bolt: <Icon name="Zap" size={18} />,
  users: <Icon name="Users" size={18} />,
  target: <Icon name="Target" size={18} />,
  wrench: <Icon name="Wrench" size={18} />,
  box: <Icon name="Package" size={18} />,
  alert: <Icon name="CircleAlert" size={18} />,
  gear: <Icon name="SlidersHorizontal" size={18} />,
  plus: <Icon name="Plus" size={18} />,
  shield: <Icon name="ShieldCheck" size={18} />,
};

type Tone = "sun" | "good" | "bad" | "warn" | "ink";
const CHIP: Record<Tone, string> = {
  sun: "kpi-sun", good: "kpi-good", bad: "kpi-bad", warn: "kpi-warn", ink: "kpi-ink",
};

function KpiCard({ icon, label, value, sub, d, invert, tone = "sun", spark, sparkColor = "#248a18" }: {
  icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode; d?: number | null; invert?: boolean; tone?: Tone; spark?: number[]; sparkColor?: string;
}) {
  const good = d == null ? null : invert ? d < 0 : d >= 0;
  return (
    <div className="card kpi-card anim-up">
      <div className="kpi-top">
        <span className="truncate">{label}</span>
        <span className={`kpi-icon ${CHIP[tone]}`}>{icon}</span>
      </div>
      <div className="kpi-value">
        <strong>{value}</strong>
        {spark && <span className="kpi-spark hidden xl:block"><Sparkline data={spark} color={sparkColor} width={84} height={28} /></span>}
      </div>
      <div className="kpi-bottom">
        <span className="truncate">{sub}</span>
        {d != null && Number.isFinite(d) && (
          <span className={`delta-pill ${good ? "delta-up" : "delta-down"}`}>
            <Icon name={d >= 0 ? "TrendingUp" : "TrendingDown"} size={12} />{Math.abs(d).toFixed(1)}%
          </span>
        )}
      </div>
    </div>
  );
}

export function DashboardView({ data, finance, prefs, setup, linked = true }: { data: any; finance: boolean; prefs: { hidden?: string[]; order?: string[] }; setup: Record<string, number>; linked?: boolean }) {
  const { t, w, money, n, can, user, company, lang, fxRate, aedRate } = useApp();
  const { run } = useRun();
  const [hidden, setHidden] = useState<string[]>(prefs.hidden ?? []);
  const [order, setOrder] = useState<string[]>([...(prefs.order ?? []).filter((x) => (WIDGETS as readonly string[]).includes(x)), ...WIDGETS.filter((x) => !(prefs.order ?? []).includes(x))]);
  const [cust, setCust] = useState(false);
  const k = data.kpi, c = data.charts;
  const names: Record<string, string> = { kpi: t("Key indicators", "المؤشرات الرئيسية"), finance: t("Financial trends", "الاتجاهات المالية"), billing: t("Invoices & payments", "الفواتير والمدفوعات"), projects: t("Projects", "المشاريع"), sales: t("Sales & pipeline", "المبيعات والمسار"), inventory: t("Inventory", "المخزون"), staff: t("Team performance", "أداء الفريق"), alerts: t("Alerts & urgent tasks", "التنبيهات والمهام العاجلة") };
  const save = async (h: string[], o: string[]) => { setHidden(h); setOrder(o); await run(() => act("prefs.save", { key: "dashboard", value: { hidden: h, order: o } })); };
  const move = (key: string, d: number) => { const i = order.indexOf(key), j = i + d; if (j < 0 || j >= order.length) return; const o = [...order]; [o[i], o[j]] = [o[j], o[i]]; save(hidden, o); };
  const periods = [[7, t("7 days", "7 أيام")], [30, t("30 days", "30 يوماً")], [90, t("90 days", "90 يوماً")], [365, t("1 year", "سنة")]] as const;
  const lbl = (s: string) => w(s);
  const punch = async (mode: "in" | "out") => { await run(() => act("attendance.punch", { mode }), mode === "in" ? t("Checked in", "تم تسجيل الحضور") : t("Checked out", "تم تسجيل الانصراف")); };

  const now = new Date();
  const greet = now.getHours() < 12 ? t("Good morning", "صباح الخير") : now.getHours() < 18 ? t("Good afternoon", "نهارك سعيد") : t("Good evening", "مساء الخير");
  const todayStr = now.toLocaleDateString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const revSpark = (c.monthly ?? []).map((x: any) => Number(x.revenue) || 0);
  const expSpark = (c.monthly ?? []).map((x: any) => Number(x.expenses) || 0);
  const profitSpark = (c.monthly ?? []).map((x: any) => (Number(x.revenue) || 0) - (Number(x.expenses) || 0));
  const cashSpark = (c.cashflow ?? []).map((x: any) => Number(x.inflow) || 0);
  const quick = ([
    [t("Quick cash sale", "بيع سريع نقدي"), "/quick-sale", "sales.create"],
    [t("New invoice", "فاتورة جديدة"), "/r/invoices", "sales.create"],
    [t("New quotation", "عرض سعر جديد"), "/r/quotes", "sales.create"],
    [t("New customer", "عميل جديد"), "/r/customers", "crm.create"],
    [t("New project", "مشروع جديد"), "/r/projects", "projects.create"],
    [t("Reports", "التقارير"), "/reports", null],
  ] as const).filter(([, , p]) => !p || can(p));

  const render: Record<string, React.ReactNode> = {
    kpi: (
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {finance && <>
          <KpiCard icon={ico.cash} label={t("Revenue", "الإيرادات")} value={money(k.revenue.cur)} d={delta(k.revenue.cur, k.revenue.prev)} sub={t("vs previous period", "مقارنة بالفترة السابقة")} spark={revSpark} sparkColor="#22b80e" />
          <KpiCard icon={ico.receipt} label={t("Expenses", "المصروفات")} value={money(k.expenses.cur)} d={delta(k.expenses.cur, k.expenses.prev) == null ? null : -(delta(k.expenses.cur, k.expenses.prev) as number)} invert sub={t("vs previous period", "مقارنة بالفترة السابقة")} spark={expSpark} sparkColor="#d6403a" tone="bad" />
          <KpiCard icon={ico.trend} label={t("Net profit", "صافي الربح")} value={money(k.profit.cur)} tone={k.profit.cur >= 0 ? "good" : "bad"} d={delta(k.profit.cur, k.profit.prev)} sub={`${t("Gross margin", "الهامش الإجمالي")} ${k.grossMargin}%`} spark={profitSpark} sparkColor={k.profit.cur >= 0 ? "#22b80e" : "#d6403a"} />
          <KpiCard icon={ico.wallet} label={t("Cash & bank", "النقد والبنوك")} value={money(k.cash)} sub={`${t("Receivable", "مستحق")} ${money(k.ar)}`} spark={cashSpark} sparkColor="#2f7fd0" tone="ink" />
        </>}
        <KpiCard tone="warn" icon={ico.folder} label={t("Active projects", "المشاريع النشطة")} value={n(k.activeProjects)} sub={`${n(k.completedProjects)} ${t("completed", "مكتملة")}`} />
        <KpiCard icon={ico.clock} label={t("Late projects", "المشاريع المتأخرة")} value={n(k.lateProjects)} tone={k.lateProjects ? "bad" : "good"} sub={`${t("Avg progress", "متوسط الإنجاز")} ${k.avgProgress}%`} />
        <KpiCard tone="ink" icon={ico.cart} label={t("Sales orders", "طلبات البيع")} value={n(k.orders.cur)} d={delta(k.orders.cur, k.orders.prev)} sub={money(k.ordersValue.cur)} />
        <KpiCard tone="warn" icon={ico.bolt} label={t("Installed capacity", "القدرة المركّبة")} value={`${n(k.installedKw, 1)} kWp`} sub={`${n(k.employees)} ${t("employees", "موظف")}`} />
      </div>
    ),
    finance: finance ? (
      <div className="space-y-4">
        <div className="grid lg:grid-cols-3 gap-4">
          <div className="card card-pad lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="font-bold">{t("Revenue vs expenses (6 months)", "الإيرادات والمصروفات (6 أشهر)")}</div>
              <div className="text-[12px] text-muted">{t("Revenue", "الإيرادات")}: <b className="text-ok tabular-nums">{money(c.monthly.reduce((s: number, x: any) => s + (Number(x.revenue) || 0), 0))}</b></div>
            </div>
            <BarChart data={c.monthly} series={[{ key: "revenue", label: t("Revenue", "الإيرادات"), color: "#3ecf16" }, { key: "expenses", label: t("Expenses", "المصروفات"), color: "#94a3b8" }]} />
          </div>
          <div className="card card-pad">
            <div className="font-bold mb-3">{t("Cash flow", "التدفقات النقدية")}</div>
            <LineChart data={c.cashflow} series={[{ key: "inflow", label: t("Cash in", "داخل"), color: "#22b80e" }, { key: "outflow", label: t("Cash out", "خارج"), color: "#d6403a" }]} />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiCard icon={ico.cash} label={t("Receivables", "الذمم المدينة")} value={money(k.ar)} sub={`${t("Overdue", "متأخرة")} ${money(k.overdueAr)}`} tone={k.overdueAr ? "warn" : "sun"} />
          <KpiCard icon={ico.receipt} label={t("Payables", "الذمم الدائنة")} value={money(k.ap)} tone="ink" />
          <KpiCard icon={ico.shield} label={t("Pending approvals", "موافقات معلقة")} value={n(k.pendingApprovals)} tone={k.pendingApprovals ? "warn" : "good"} />
        </div>
      </div>) : null,
    billing: finance ? (
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card card-pad">
          <div className="flex items-center justify-between mb-3"><div className="font-bold">{t("Latest invoices", "أحدث الفواتير")}</div><Link href="/r/invoices" className="text-[12px] text-info font-semibold">{t("View all", "عرض الكل")}</Link></div>
          {!data.latestInvoices?.length ? <div className="text-muted py-8 text-center">{t("No invoices yet", "لا فواتير بعد")}</div> : (
            <ul className="space-y-1.5">{data.latestInvoices.map((inv: any) => (
              <li key={inv.id}><Link href={`/r/invoices/${inv.id}`} className="flex items-center gap-2 hover:bg-sun-50 rounded-lg px-2 py-1.5 transition">
                <span className="flex-1 min-w-0"><span className="block font-semibold tabular-nums truncate">{inv.number}</span><span className="block text-[12px] text-muted truncate">{inv.customer ?? "—"} · {inv.issueDate}</span></span>
                <span className="text-end shrink-0"><span className="block font-bold tabular-nums">{money(inv.total)}</span><Badge v={inv.status} /></span>
              </Link></li>))}
            </ul>)}
        </div>
        <div className="card card-pad">
          <div className="flex items-center justify-between mb-3"><div className="font-bold">{t("Overdue & due soon", "فواتير متأخرة وقادمة")}</div>{data.dueInvoices?.length ? <span className="badge b-red">{n(data.dueInvoices.length)}</span> : null}</div>
          {!data.dueInvoices?.length ? <div className="text-ok py-8 text-center font-semibold flex items-center justify-center gap-2"><Icon name="CircleCheck" size={19} />{t("Nothing overdue", "لا مستحقات متأخرة")}</div> : (
            <ul className="space-y-1.5">{data.dueInvoices.map((inv: any) => { const overdue = String(inv.dueDate) < new Date().toISOString().slice(0, 10); return (
              <li key={inv.id}><Link href={`/r/invoices/${inv.id}`} className="flex items-center gap-2 hover:bg-sun-50 rounded-lg px-2 py-1.5 transition">
                <span className="flex-1 min-w-0"><span className="block font-semibold tabular-nums truncate">{inv.number}</span><span className="block text-[12px] text-muted truncate">{inv.customer ?? "—"}</span></span>
                <span className="text-end shrink-0"><span className="block font-bold tabular-nums text-bad">{money(Number(inv.total) - Number(inv.paidAmount))}</span><span className={`block text-[11px] tabular-nums ${overdue ? "text-bad font-bold" : "text-amber-600"}`}>{t("Due", "الاستحقاق")} {inv.dueDate}</span></span>
              </Link></li>); })}
            </ul>)}
        </div>
        <div className="card card-pad">
          <div className="flex items-center justify-between mb-3"><div className="font-bold">{t("Latest payments", "أحدث المدفوعات")}</div><Link href="/r/payments" className="text-[12px] text-info font-semibold">{t("View all", "عرض الكل")}</Link></div>
          {!data.latestPayments?.length ? <div className="text-muted py-8 text-center">{t("No payments yet", "لا مدفوعات بعد")}</div> : (
            <ul className="space-y-1.5">{data.latestPayments.map((p: any) => (
              <li key={p.id} className="flex items-center gap-2 px-2 py-1.5">
                <span className="flex-1 min-w-0"><span className="block font-semibold tabular-nums truncate">{p.number}{p.invoiceNumber ? <span className="text-muted font-normal"> · {p.invoiceNumber}</span> : null}</span><span className="block text-[12px] text-muted truncate">{p.customer || p.supplier || "—"} · {p.paymentDate} · {w(p.method)}</span></span>
                <span className={`font-bold tabular-nums shrink-0 ${p.direction === "in" ? "text-ok" : "text-bad"}`}>{p.direction === "in" ? "+" : "−"}{money(p.amount)}</span>
              </li>))}
            </ul>)}
        </div>
      </div>) : null,
    projects: (
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card card-pad"><div className="font-bold mb-3">{t("Projects by status", "المشاريع حسب الحالة")}</div><Donut data={c.projectsByStatus.map((x: any) => ({ label: lbl(x.label), value: x.value }))} size={150} /></div>
        <div className="card card-pad lg:col-span-2"><div className="font-bold mb-3">{t("Delayed projects", "المشاريع المتأخرة")}</div>
          {!data.lateProjects.length ? <div className="text-ok py-8 text-center font-semibold flex items-center justify-center gap-2"><Icon name="CircleCheck" size={19} />{t("No delayed projects", "لا توجد مشاريع متأخرة")}</div> : <div className="space-y-3">{data.lateProjects.map((p: any) => <Link key={p.id} href={`/r/projects/${p.id}`} className="flex items-center gap-3 hover:bg-sun-50 rounded-xl p-2 transition"><div className="min-w-0 flex-1"><div className="font-semibold truncate">{p.code} · {p.name}</div><div className="text-xs text-bad">{t("Planned end", "الانتهاء المخطط")} {p.endDate}</div></div><div className="w-32 shrink-0"><Progress value={p.progress} /></div></Link>)}</div>}
        </div>
      </div>),
    sales: (
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:col-span-2 content-start">
          <KpiCard icon={ico.users} label={t("Open leads", "عملاء محتملون")} value={n(k.openLeads)} sub={money(k.pipelineValue)} />
          <KpiCard icon={ico.target} label={t("Quote conversion", "نسبة تحويل العروض")} value={`${k.quoteConversion}%`} tone="good" />
          <KpiCard icon={ico.alert} label={t("Open complaints", "شكاوى مفتوحة")} value={n(k.openTickets)} tone={k.openTickets ? "warn" : "good"} />
          <KpiCard icon={ico.wrench} label={t("Open maintenance", "صيانة مفتوحة")} value={n(k.openMaintenance)} tone="ink" />
        </div>
        <div className="card card-pad"><div className="font-bold mb-3">{t("Leads by stage", "العملاء المحتملون حسب المرحلة")}</div><Donut data={c.leadsByStage.map((x: any) => ({ label: lbl(x.label), value: x.value }))} size={140} /></div>
      </div>),
    inventory: (
      <div className="space-y-4">
        <div className="grid lg:grid-cols-3 gap-4">
          <div className="grid gap-3 sm:gap-4 content-start">
            <KpiCard tone="good" icon={ico.box} label={t("Inventory value", "قيمة المخزون")} value={money(k.inventoryValue)} />
            <KpiCard icon={ico.alert} label={t("Low-stock items", "أصناف منخفضة المخزون")} value={n(k.lowStock)} tone={k.lowStock ? "bad" : "good"} sub={can("inventory.read") ? <Link href="/inventory/balances" className="text-info font-semibold">{t("View", "عرض")}</Link> : undefined} />
          </div>
          <div className="card card-pad lg:col-span-2"><div className="font-bold mb-3">{t("Stock value by category", "قيمة المخزون حسب الفئة")}</div><Donut data={c.stockByCategory.map((x: any) => ({ label: lbl(x.label), value: Number(x.value) }))} size={150} fmt={(v) => n(v)} /></div>
        </div>
        {can("inventory.read") && data.lowStockItems?.length > 0 && (
          <div className="card card-pad">
            <div className="flex items-center justify-between mb-3"><div className="font-bold">{t("Items needing reorder", "أصناف تحتاج إعادة طلب")}</div><Link href="/inventory/balances" className="text-[12px] text-info font-semibold">{t("Inventory balances", "أرصدة المخزون")}</Link></div>
            <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-2">{data.lowStockItems.map((p: any) => (
              <li key={p.id} className="flex items-center gap-2 text-[13px]"><span className="flex-1 min-w-0 truncate"><span className="font-mono text-[12px] text-muted tabular-nums">{p.sku}</span> <span className="font-medium">{p.name}</span></span><span className="tabular-nums text-bad font-bold shrink-0">{n(Number(p.qty))} / {n(Number(p.reorderLevel))}</span></li>))}
            </ul>
          </div>)}
      </div>),
    staff: (
      <div className="card overflow-hidden"><div className="font-bold p-4 pb-2">{t("Employee performance", "أداء الموظفين")}</div><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Employee", "الموظف")}</th><th className="num">{t("Sales revenue", "إيرادات المبيعات")}</th><th className="num">{t("Tasks done", "المهام المنجزة")}</th><th className="num">{t("Tasks open", "المهام المفتوحة")}</th></tr></thead>
        <tbody>{data.staff.map((s: any) => <tr key={s.name}><td><div className="flex items-center gap-2.5"><span className="w-8 h-8 rounded-full bg-sun-50 text-sun-600 font-bold flex items-center justify-center text-[13px] shrink-0">{(s.name || "?").trim().charAt(0)}</span><span className="font-semibold">{s.name}</span></div></td><td className="num">{money(s.revenue)}</td><td className="num">{s.tasksDone}</td><td className="num">{s.tasksOpen}</td></tr>)}</tbody></table></div></div>),
    alerts: (
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card card-pad"><div className="font-bold mb-3">{t("Urgent tasks", "المهام العاجلة")} {k.overdueTasks > 0 && <span className="badge b-red ms-2">{k.overdueTasks} {t("overdue", "متأخرة")}</span>}</div>
          {!data.urgentTasks.length ? <div className="text-muted py-8 text-center">{t("Nothing urgent", "لا مهام عاجلة")}</div> : <ul className="space-y-2.5">{data.urgentTasks.map((x: any) => <li key={x.id} className="flex items-center gap-3"><Badge v={x.priority} /><span className="flex-1 truncate">{x.title}<span className="text-xs text-muted"> · {x.assignee ?? "—"}</span></span><span className={`text-xs tabular-nums ${x.dueDate < new Date().toISOString().slice(0, 10) ? "text-bad font-bold" : "text-muted"}`}>{x.dueDate}</span></li>)}</ul>}</div>
        <div className="card card-pad"><div className="font-bold mb-3">{t("Needs attention", "يحتاج إلى انتباه")}</div>
          <ul className="space-y-1 text-[13.5px]">
            {[[k.pendingApprovals, t("Approval requests pending", "طلبات موافقة معلقة"), "/approvals"], [k.lowStock, t("Items below reorder level", "أصناف تحت حد إعادة الطلب"), "/inventory/balances"], [k.lateProjects, t("Projects past planned end date", "مشاريع تجاوزت موعدها"), "/r/projects"], [k.openTickets, t("Open customer complaints", "شكاوى عملاء مفتوحة"), "/r/tickets"], [k.openMaintenance, t("Open maintenance requests", "طلبات صيانة مفتوحة"), "/r/maintenance_requests"]].map(([v, label, href]) => (
              <li key={String(label)}><Link href={String(href)} className="flex items-center justify-between hover:bg-sun-50 rounded-xl px-2.5 py-2 transition"><span className="font-medium">{label as string}</span><b className={`tabular-nums text-[13px] px-2.5 py-0.5 rounded-full ${Number(v) ? "bg-red-50 text-bad" : "bg-emerald-50 text-ok"}`}>{n(Number(v))}</b></Link></li>))}
          </ul></div>
      </div>),
  };

  return (
    <>
      {/* ===== Solaria page heading ===== */}
      <div className="page-heading anim-up" style={{ marginBottom: 16 }}>
        <div className="min-w-0">
          <div className="eyebrow"><span className="online-dot" />{t("Overview of your business", "نظرة شاملة على أعمالك")}</div>
          <h1>{t("Dashboard", "لوحة التحكم")}<span className="heading-dot">.</span></h1>
          <p>{greet}{user?.name ? `، ${user.name}` : ""}{company ? <span className="text-muted"> · {company}</span> : null}</p>
          <div className="date-label"><Icon name="CalendarDays" size={13} />{todayStr}<span className="hidden sm:inline"><span className="opacity-50"> · </span><span dir="auto" className="whitespace-nowrap">{data.period.from} ← {data.period.to}</span></span></div>
        </div>
        <div className="heading-actions no-print">
          <div className="flex rounded-[8px] border border-line bg-card overflow-hidden" style={{ boxShadow: "var(--shadow)" }}>
            {periods.map(([d, label]) => <Link key={d} href={`/dashboard?days=${d}`} className={`px-3 py-2 text-[12px] font-medium transition ${data.period.days === d ? "period-active" : "text-muted hover:text-txt"}`}>{label}</Link>)}
          </div>
          {linked && <>
            <button type="button" className="btn btn-primary" onClick={() => punch("in")}><Icon name="Clock" size={16} />{t("Check in", "حضور")}</button>
            <button type="button" className="btn" onClick={() => punch("out")}>{t("Check out", "انصراف")}</button>
          </>}
          <button type="button" className="btn" onClick={() => setCust(true)}><Icon name="SlidersHorizontal" size={16} />{t("Customize", "تخصيص")}</button>
        </div>
      </div>
      {(quick.length > 0 || fxRate > 0 || aedRate > 0 || can("admin.update")) && (
        <div className="flex flex-wrap gap-2 mb-5 anim-up no-print">
          {quick.map(([label, href], qi) => (
            <Link key={href} href={href} className={`btn btn-sm${qi === 0 ? " btn-primary" : ""}`}>
              <Icon name="Plus" size={14} className="text-sun-600" />{label}
            </Link>
          ))}
          <span className="btn btn-sm pointer-events-none" style={fxRate > 0 ? { background: "var(--green-tint)", borderColor: "var(--green-border)", color: "var(--green-ink)", boxShadow: "none" } : { background: "#fef3c7", borderColor: "#f59e0b", color: "#92400e", boxShadow: "none" }}>
            <Icon name="Banknote" size={15} />
            {fxRate > 0 ? <>{t("USD rate today", "الدولار اليوم")} = {n(fxRate)} {t("SDG", "ج.س")}</> : t("USD rate not set", "سعر الدولار غير مضبوط")}
          </span>
          <span className="btn btn-sm pointer-events-none" style={aedRate > 0 ? { background: "var(--green-tint)", borderColor: "var(--green-border)", color: "var(--green-ink)", boxShadow: "none" } : { background: "#fef3c7", borderColor: "#f59e0b", color: "#92400e", boxShadow: "none" }}>
            <Icon name="Banknote" size={15} />
            {aedRate > 0 ? <>{t("AED rate today", "الدرهم اليوم")} = {n(aedRate)} {t("SDG", "ج.س")}</> : t("AED rate not set", "سعر الدرهم غير مضبوط")}
          </span>
          {can("admin.update") && (
            <Link href="/admin/fx" className="btn btn-sm btn-primary">
              <Icon name="Settings" size={14} />{t("Edit today's rates", "تعديل أسعار اليوم")}
            </Link>
          )}
        </div>
      )}

      {Object.values(setup).some((v) => v === 0) && (
        <div className="card card-pad mb-6 banner-green anim-up">
          <div className="font-bold mb-1 flex items-center gap-2" style={{ color: "var(--green-ink)" }}><Icon name="Sparkles" size={17} />{t("Getting started", "ابدأ من هنا")}</div>
          <p className="text-muted text-[13px] mb-3">{t("This is a fresh system with no data yet. Start by adding your master data:", "هذا نظام جديد بلا بيانات بعد (أو بلا بعضها). ابدأ بإضافة البيانات الأساسية الناقصة:")}</p>
          <div className="flex flex-wrap gap-2">
            {([["products", t("Products & equipment", "المنتجات والمعدات"), "/r/products", "inventory.create"], ["suppliers", t("Suppliers", "الموردون"), "/r/suppliers", "procurement.create"], ["customers", t("Customers", "العملاء"), "/r/customers", "crm.create"], ["employees", t("Employees", "الموظفون"), "/r/employees", "hr.create"], ["projects", t("First project", "أول مشروع"), "/r/projects", "projects.create"]] as const)
              .filter(([k, , , p]) => setup[k] === 0 && can(p)).map(([k, label, href]) => <Link key={k} href={href} className="btn btn-sm"><Icon name="Plus" size={13} />{label}</Link>)}
          </div>
        </div>
      )}

      <div className="space-y-7">
        {order.filter((x) => !hidden.includes(x) && render[x]).map((key, idx) => (
          <section key={key} className="anim-up" style={{ animationDelay: `${idx * 70}ms` }}>
            <div className="flex items-center gap-2.5 mb-3">
              <span className="w-1.5 h-[18px] rounded-full bg-sun" />
              <h2 className="text-[13px] font-bold" style={{ color: "var(--muted)" }}>{names[key]}</h2>
            </div>
            {render[key]}
          </section>
        ))}
      </div>

      <Modal open={cust} onClose={() => setCust(false)} title={t("Customize dashboard", "تخصيص لوحة المعلومات")}>
        <p className="text-muted text-sm mb-3">{t("Show, hide and reorder widgets. Your layout is saved to your account.", "أظهر أو أخفِ أو أعد ترتيب العناصر. يُحفظ التخطيط في حسابك.")}</p>
        <ul className="space-y-1.5">{order.map((key, i) => (
          <li key={key} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2"><input type="checkbox" className="w-4 h-4" checked={!hidden.includes(key)} onChange={(e) => save(e.target.checked ? hidden.filter((x) => x !== key) : [...hidden, key], order)} /><span className="flex-1">{names[key]}</span>
            <button className="btn btn-sm btn-icon" disabled={i === 0} onClick={() => move(key, -1)}>↑</button><button className="btn btn-sm btn-icon" disabled={i === order.length - 1} onClick={() => move(key, 1)}>↓</button></li>))}</ul>
      </Modal>
    </>
  );
}

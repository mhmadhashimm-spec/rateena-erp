import { guard } from "@/lib/page";
import { getDashboard } from "@/lib/dashboard";
import { can } from "@/lib/auth";
import { scopedBranchId } from "@/lib/branch";
import { Forbidden } from "@/components/Forbidden";
import { DashboardView } from "@/components/DashboardView";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { ok, user } = await guard("dashboard.read");
  if (!ok) return <Forbidden />;
  const sp = await searchParams;
  const days = [7, 30, 90, 365].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const data = await getDashboard(days, user);
  const finance = can(user, "finance.read");
  if (!finance) {
    data.charts.monthly = []; data.charts.cashflow = [];
    Object.assign(data.kpi, { revenue: { cur: 0, prev: 0 }, expenses: { cur: 0, prev: 0 }, profit: { cur: 0, prev: 0 }, cash: 0, ar: 0, ap: 0, overdueAr: 0, grossMargin: 0 });
  }
  const { q1 } = await import("@/lib/sql");
  const sb = scopedBranchId(user);
  const custW = sb != null ? ` WHERE branch_id IS NULL OR branch_id = ${sb}` : "";
  const projW = sb != null ? ` WHERE customer_id IN (SELECT id FROM customers WHERE branch_id IS NULL OR branch_id = ${sb})` : "";
  const empW = sb != null ? ` WHERE EXISTS (SELECT 1 FROM users uu WHERE uu.id = employees.user_id AND (uu.branch_id IS NULL OR uu.branch_id = ${sb}))` : "";
  const counts = await q1(`SELECT (SELECT COUNT(*)::int FROM products) AS products, (SELECT COUNT(*)::int FROM customers${custW}) AS customers, (SELECT COUNT(*)::int FROM suppliers) AS suppliers,
    (SELECT COUNT(*)::int FROM employees${empW}) AS employees, (SELECT COUNT(*)::int FROM projects${projW}) AS projects`);
  const emp = await q1(`SELECT COUNT(*)::int AS n FROM employees WHERE user_id = $1 AND status <> 'terminated'`, [user.id]);
  return <DashboardView setup={counts} data={data} finance={finance} linked={emp.n > 0} prefs={(user.preferences.dashboard as any) ?? {}} />;
}

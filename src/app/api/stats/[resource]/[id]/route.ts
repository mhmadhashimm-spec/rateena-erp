import { route, ApiError } from "@/lib/api";
import { q1, num } from "@/lib/sql";
import { can } from "@/lib/auth";
import { RES, resPerm } from "@/lib/resources";

export const dynamic = "force-dynamic";

/** Small summary figures shown on top of detail pages (customer / supplier / product). */
export const GET = route(async ({ params, user }) => {
  const r = RES[params.resource];
  if (!r || !can(user, resPerm(r, "read"))) throw new ApiError(403, "Forbidden", "forbidden");
  const id = parseInt(params.id, 10);
  if (params.resource === "customers") {
    const a = await q1(`SELECT COUNT(*)::int AS invoices, COALESCE(SUM(total),0) AS invoiced, COALESCE(SUM(total-paid_amount),0) AS outstanding FROM invoices WHERE customer_id=$1 AND status IN ('issued','partial','paid')`, [id]);
    const p = await q1(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE status NOT IN ('delivered','cancelled'))::int AS active FROM projects WHERE customer_id=$1`, [id]);
    const t = await q1(`SELECT COUNT(*)::int AS n FROM tickets WHERE customer_id=$1 AND status IN ('open','in_progress')`, [id]);
    const s = await q1(`SELECT COUNT(*)::int AS n FROM installed_systems WHERE customer_id=$1`, [id]);
    return { items: [
      { label: ["Total purchases", "إجمالي المشتريات"], value: num(a.invoiced), type: "money" }, { label: ["Outstanding balance", "الرصيد المستحق"], value: num(a.outstanding), type: "money", tone: num(a.outstanding) > 0 ? "warn" : undefined },
      { label: ["Projects (active)", "المشاريع (النشطة)"], value: `${p.n} (${p.active})` }, { label: ["Installed systems", "الأنظمة المركّبة"], value: s.n }, { label: ["Open complaints", "شكاوى مفتوحة"], value: t.n, tone: t.n ? "bad" : undefined } ] };
  }
  if (params.resource === "suppliers") {
    const a = await q1(`SELECT COUNT(*)::int AS orders, COALESCE(SUM(total),0) AS total FROM purchase_orders WHERE supplier_id=$1 AND status NOT IN ('draft','cancelled','rejected')`, [id]);
    const o = await q1(`SELECT COALESCE(SUM(total-paid_amount),0) AS due FROM supplier_invoices WHERE supplier_id=$1 AND status IN ('posted','partial')`, [id]);
    const s = await q1(`SELECT rating FROM suppliers WHERE id=$1`, [id]);
    return { items: [{ label: ["Purchase orders", "أوامر الشراء"], value: a.orders }, { label: ["Total ordered", "إجمالي المشتريات"], value: num(a.total), type: "money" }, { label: ["Payable balance", "الرصيد المستحق للمورد"], value: num(o.due), type: "money", tone: num(o.due) > 0 ? "warn" : undefined }, { label: ["Rating", "التقييم"], value: `${s.rating} / 5` }] };
  }
  if (params.resource === "products") {
    const a = await q1(`SELECT COALESCE(SUM(quantity),0) AS qty FROM stock_movements WHERE product_id=$1`, [id]);
    const p = await q1(`SELECT cost_price, reorder_level FROM products WHERE id=$1`, [id]);
    const w = await q1(`SELECT COUNT(*)::int AS n FROM serial_numbers WHERE product_id=$1 AND status='in_stock'`, [id]);
    return { items: [{ label: ["On hand (all warehouses)", "المتوفر (كل المستودعات)"], value: num(a.qty), tone: num(p.reorderLevel) > 0 && num(a.qty) <= num(p.reorderLevel) ? "bad" : undefined }, { label: ["Stock value", "قيمة المخزون"], value: num(a.qty) * num(p.costPrice), type: "money" }, { label: ["Serials in stock", "أرقام تسلسلية متاحة"], value: w.n }] };
  }
  return { items: [] };
});

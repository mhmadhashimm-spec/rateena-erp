import { route } from "@/lib/api";
import { q, q1, num, r2 } from "@/lib/sql";

export const dynamic = "force-dynamic";
export const GET = route(async ({ params }) => {
  const id = parseInt(params.id, 10);
  const fin = await q1(`SELECT COALESCE(SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit END),0) AS revenue,
      COALESCE(SUM(CASE WHEN a.sys_key='cogs' THEN l.debit-l.credit END),0) AS materials,
      COALESCE(SUM(CASE WHEN a.type='expense' AND a.sys_key IS DISTINCT FROM 'cogs' THEN l.debit-l.credit END),0) AS other_costs
    FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE l.project_id=$1`, [id]);
  const inv = await q1("SELECT COALESCE(SUM(total),0) AS invoiced, COALESCE(SUM(paid_amount),0) AS collected FROM invoices WHERE project_id=$1 AND status IN ('issued','partial','paid')", [id]);
  const bom = await q(`SELECT b.id, b.product_id, b.quantity, b.issued_qty, b.unit_cost, b.unit_price, p.sku, p.name, p.category, p.track_serial,
      COALESCE((SELECT SUM(quantity) FROM stock_movements m WHERE m.product_id=b.product_id),0) AS stock FROM project_bom b JOIN products p ON p.id=b.product_id WHERE b.project_id=$1 ORDER BY b.id`, [id]);
  const phases = await q("SELECT COALESCE(phase,'other') AS phase, COUNT(*)::int AS tasks, ROUND(AVG(progress))::int AS progress FROM tasks WHERE project_id=$1 GROUP BY 1", [id]);
  const loads = await q("SELECT * FROM project_loads WHERE project_id=$1 ORDER BY id", [id]);
  const team = await q("SELECT t.id, t.role, u.id AS user_id, u.name FROM project_team t JOIN users u ON u.id=t.user_id WHERE t.project_id=$1", [id]);
  const issued = await q(`SELECT m.id, m.created_at, p.sku, p.name, -m.quantity AS qty, m.unit_cost, m.ref_type, u.name AS by FROM stock_movements m JOIN products p ON p.id=m.product_id LEFT JOIN users u ON u.id=m.user_id WHERE m.project_id=$1 ORDER BY m.id DESC LIMIT 100`, [id]);
  const revenue = num(fin.revenue), cost = num(fin.materials) + num(fin.otherCosts);
  return { financial: { revenue, materials: num(fin.materials), otherCosts: num(fin.otherCosts), profit: r2(revenue - cost), margin: revenue ? r2(((revenue - cost) / revenue) * 100) : 0, invoiced: num(inv.invoiced), collected: num(inv.collected) },
    bom, bomCost: r2(bom.reduce((s: number, b: any) => s + num(b.quantity) * num(b.unitCost), 0)), bomPrice: r2(bom.reduce((s: number, b: any) => s + num(b.quantity) * num(b.unitPrice), 0)), phases, loads, team, issued };
}, { perm: "projects.read" });

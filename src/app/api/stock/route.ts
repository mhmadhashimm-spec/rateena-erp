import { route } from "@/lib/api";
import { q } from "@/lib/sql";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const p: unknown[] = []; const where: string[] = ["pr.is_active"];
  const add = (v: unknown) => { p.push(v); return `$${p.length}`; };
  if (sp.get("q")) { const x = add(`%${sp.get("q")}%`); where.push(`(pr.sku ILIKE ${x} OR pr.name ILIKE ${x} OR pr.brand ILIKE ${x})`); }
  if (sp.get("category")) where.push(`pr.category = ${add(sp.get("category"))}`);
  const whF = sp.get("warehouseId") ? ` AND m.warehouse_id = ${add(parseInt(sp.get("warehouseId")!, 10))}` : "";
  const rows = await q(`SELECT pr.id, pr.sku, pr.name, pr.category, pr.unit, pr.cost_price, pr.sale_price, pr.reorder_level, pr.track_serial,
      COALESCE((SELECT SUM(m.quantity) FROM stock_movements m WHERE m.product_id=pr.id ${whF}),0) AS qty,
      COALESCE((SELECT SUM(m.quantity) FROM stock_movements m WHERE m.product_id=pr.id),0) AS total_qty,
      COALESCE((SELECT jsonb_object_agg(w.name, b.q) FROM (SELECT warehouse_id, SUM(quantity) AS q FROM stock_movements WHERE product_id=pr.id GROUP BY warehouse_id HAVING SUM(quantity) <> 0) b JOIN warehouses w ON w.id=b.warehouse_id),'{}'::jsonb) AS by_warehouse
    FROM products pr WHERE ${where.join(" AND ")} ORDER BY pr.category, pr.sku`, p);
  const out = rows.filter((r: any) => !sp.get("low") || (r.reorderLevel > 0 && r.totalQty <= r.reorderLevel));
  return { rows: out };
}, { perm: "inventory.read" });

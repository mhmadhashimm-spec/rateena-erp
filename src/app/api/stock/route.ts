import { route } from "@/lib/api";
import { q } from "@/lib/sql";
import { pool } from "@/db";
import { scopedBranchId, assertWarehouseAccess, type BranchUser } from "@/lib/branch";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const p: unknown[] = []; const where: string[] = ["pr.is_active"];
  const add = (v: unknown) => { p.push(v); return `$${p.length}`; };
  if (sp.get("q")) { const x = add(`%${sp.get("q")}%`); where.push(`(pr.sku ILIKE ${x} OR pr.name ILIKE ${x} OR pr.brand ILIKE ${x})`); }
  if (sp.get("category")) where.push(`pr.category = ${add(sp.get("category"))}`);
  const sb = scopedBranchId(user as BranchUser);
  const whId = sp.get("warehouseId") ? parseInt(sp.get("warehouseId")!, 10) : null;
  if (whId != null) await assertWarehouseAccess(pool as any, user as BranchUser, whId);
  const whF = whId != null ? ` AND m.warehouse_id = ${add(whId)}` : "";
  // Branch-scoped users only count stock in their own (or unassigned) warehouses.
  const branchMovF = sb != null && whId == null ? ` AND m.warehouse_id IN (SELECT id FROM warehouses WHERE branch_id IS NULL OR branch_id = ${add(sb)})` : "";
  const branchWhF = sb != null ? ` AND (w.branch_id IS NULL OR w.branch_id = ${add(sb)})` : "";
  const rows = await q(`SELECT pr.id, pr.sku, pr.name, pr.category, pr.unit, pr.cost_price, pr.sale_price, pr.reorder_level, pr.track_serial,
      COALESCE((SELECT SUM(m.quantity) FROM stock_movements m WHERE m.product_id=pr.id ${whF}${branchMovF}),0) AS qty,
      COALESCE((SELECT SUM(m.quantity) FROM stock_movements m WHERE m.product_id=pr.id ${branchMovF}),0) AS total_qty,
      COALESCE((SELECT jsonb_object_agg(w.name, b.q) FROM (SELECT warehouse_id, SUM(quantity) AS q FROM stock_movements WHERE product_id=pr.id GROUP BY warehouse_id HAVING SUM(quantity) <> 0) b JOIN warehouses w ON w.id=b.warehouse_id${branchWhF}),'{}'::jsonb) AS by_warehouse
    FROM products pr WHERE ${where.join(" AND ")} ORDER BY pr.category, pr.sku`, p);
  const out = rows.filter((r: any) => !sp.get("low") || (r.reorderLevel > 0 && r.totalQty <= r.reorderLevel));
  return { rows: out };
}, { perm: "inventory.read" });

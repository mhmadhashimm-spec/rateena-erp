import { route, ApiError } from "@/lib/api";
import { q } from "@/lib/sql";
import { can } from "@/lib/auth";
import { scopedBranchId } from "@/lib/branch";
import { q1 } from "@/lib/sql";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const kind = sp.get("kind"), docType = sp.get("docType"), docId = parseInt(sp.get("docId") ?? "", 10);
  if (!can(user, kind === "sales" ? "sales.read" : "procurement.read")) throw new ApiError(403, "Forbidden", "forbidden");
  // Branch-bound users must not read another branch's document lines
  // even by guessing ids (the header APIs already enforce this).
  if (kind === "sales") {
    const sb = scopedBranchId(user);
    const table = { quote: "quotes", order: "sales_orders", invoice: "invoices", proforma: "proforma_invoices" }[docType ?? ""];
    if (sb != null && table) {
      const h = await q1(`SELECT branch_id FROM ${table} WHERE id=$1`, [docId]);
      if (!h || h.branchId !== sb) throw new ApiError(403, "This document belongs to another branch", "branch_forbidden");
    }
  }
  const rows = kind === "sales"
    ? await q("SELECT l.*, p.sku, p.unit, p.track_serial, p.price_currency, p.sale_price, p.cost_price FROM sales_lines l LEFT JOIN products p ON p.id=l.product_id WHERE l.doc_type=$1 AND l.doc_id=$2 ORDER BY l.sort_order, l.id", [docType, docId])
    : await q("SELECT l.*, p.sku, p.unit, p.track_serial, p.price_currency, p.sale_price, p.cost_price FROM purchase_lines l LEFT JOIN products p ON p.id=l.product_id WHERE l.doc_type=$1 AND l.doc_id=$2 ORDER BY l.sort_order, l.id", [docType, docId]);
  return { rows };
});

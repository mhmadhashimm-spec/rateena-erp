import { route } from "@/lib/api";
import { q } from "@/lib/sql";

export const dynamic = "force-dynamic";
export const GET = route(async ({ params }) => {
  const id = parseInt(params.id, 10);
  const lines = await q("SELECT id, product_id, description, quantity, unit_price FROM purchase_lines WHERE doc_type='request' AND doc_id=$1 ORDER BY sort_order, id", [id]);
  const quotes = await q(`SELECT sq.id, sq.number, sq.status, sq.total, sq.delivery_days, sq.valid_until, s.name AS supplier, s.rating FROM supplier_quotes sq JOIN suppliers s ON s.id=sq.supplier_id WHERE sq.request_id=$1 ORDER BY sq.total`, [id]);
  const qlines = await q("SELECT doc_id, product_id, description, quantity, unit_price, line_total FROM purchase_lines WHERE doc_type='quote' AND doc_id = ANY($1)", [quotes.map((x: any) => x.id)]);
  return { lines, quotes, qlines };
}, { perm: "procurement.read" });

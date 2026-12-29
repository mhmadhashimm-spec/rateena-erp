import { q, q1, num, r2, today, type Db } from "@/lib/sql";
import { ApiError } from "@/lib/auth";

export const bad = (m: string, code = "validation") => new ApiError(400, m, code);

export async function nextNumber(c: Db, prefix: string): Promise<string> {
  const year = new Date().getFullYear();
  const key = `${prefix}-${year}`;
  const r = await q1(
    `INSERT INTO sequences (key, value) VALUES ($1, 1) ON CONFLICT (key) DO UPDATE SET value = sequences.value + 1 RETURNING value`, [key], c);
  return `${prefix}-${year}-${String(r.value).padStart(5, "0")}`;
}

export async function acctId(c: Db, key: string | number): Promise<number> {
  if (typeof key === "number") return key;
  const r = await q1("SELECT id FROM accounts WHERE sys_key = $1", [key], c);
  if (!r) throw new ApiError(500, `System account '${key}' is missing from the chart of accounts`, "no_account");
  return r.id;
}

export interface JLine { account: string | number; debit?: number; credit?: number; description?: string; projectId?: number | null; costCenterId?: number | null }

/** Posts a balanced journal entry. Idempotent per (sourceType, sourceId) -> prevents duplicate entries. */
export async function postEntry(c: Db, o: { date?: string; description: string; sourceType?: string; sourceId?: number; lines: JLine[]; userId?: number | null }): Promise<number> {
  if (o.sourceType && o.sourceId != null) {
    const ex = await q1("SELECT id FROM journal_entries WHERE source_type = $1 AND source_id = $2", [o.sourceType, o.sourceId], c);
    if (ex) return ex.id;
  }
  // Period closing: refuse postings into a closed accounting period.
  const entryDate = o.date ?? today();
  const closedPeriod = await q1("SELECT period_key FROM accounting_periods WHERE status='closed' AND $1::date BETWEEN start_date AND end_date", [entryDate], c).catch(() => null);
  if (closedPeriod) throw new ApiError(409, `Accounting period ${closedPeriod.periodKey} is closed — postings into it are blocked`, "period_closed");
  const lines = o.lines.filter((l) => num(l.debit) > 0.0001 || num(l.credit) > 0.0001);
  const dr = r2(lines.reduce((s, l) => s + num(l.debit), 0));
  const cr = r2(lines.reduce((s, l) => s + num(l.credit), 0));
  if (lines.length < 2) throw bad("Journal entry needs at least two lines");
  if (Math.abs(dr - cr) > 0.005) throw bad(`Journal entry is not balanced (debit ${dr} ≠ credit ${cr})`);
  for (const l of lines) if (num(l.debit) > 0 && num(l.credit) > 0) throw bad("A line cannot have both debit and credit");
  const number = await nextNumber(c, "JE");
  const e = await q1(
    `INSERT INTO journal_entries (number, entry_date, description, source_type, source_id, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [number, o.date ?? today(), o.description, o.sourceType ?? null, o.sourceId ?? null, o.userId ?? null], c);
  for (const l of lines) {
    await c.query(
      `INSERT INTO journal_lines (entry_id, account_id, debit, credit, description, project_id, cost_center_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [e.id, await acctId(c, l.account), r2(num(l.debit)), r2(num(l.credit)), l.description ?? null, l.projectId ?? null, l.costCenterId ?? null]);
  }
  return e.id;
}

export async function stockOf(c: Db, productId: number, warehouseId: number): Promise<number> {
  const r = await q1("SELECT COALESCE(SUM(quantity),0) AS b FROM stock_movements WHERE product_id=$1 AND warehouse_id=$2", [productId, warehouseId], c);
  return num(r.b);
}

export interface Move {
  productId: number; warehouseId: number; type: string; qty: number; unitCost?: number; projectId?: number | null;
  refType?: string; refId?: number | null; transferId?: string; note?: string; userId?: number | null;
}

export async function moveStock(c: Db, o: Move): Promise<{ id: number; unitCost: number }> {
  const p = await q1("SELECT id, sku, cost_price FROM products WHERE id = $1 FOR UPDATE", [o.productId], c);
  if (!p) throw new ApiError(404, "Product not found");
  if (!o.warehouseId) throw bad("Warehouse is required");
  if (o.qty === 0) throw bad("Quantity cannot be zero");
  if (o.qty < 0) {
    const bal = await stockOf(c, o.productId, o.warehouseId);
    if (bal + o.qty < -0.0005) throw bad(`Insufficient stock for ${p.sku}: available ${bal}, requested ${-o.qty}`, "insufficient_stock");
  }
  let unitCost = o.unitCost && o.unitCost > 0 ? o.unitCost : num(p.costPrice);
  if (o.type === "receipt" && o.qty > 0 && o.unitCost && o.unitCost > 0) {
    const t = await q1("SELECT COALESCE(SUM(quantity),0) AS t FROM stock_movements WHERE product_id=$1", [o.productId], c);
    const total = num(t.t);
    const avg = total > 0 ? (total * num(p.costPrice) + o.qty * o.unitCost) / (total + o.qty) : o.unitCost;
    await c.query("UPDATE products SET cost_price=$1 WHERE id=$2", [r2(avg), o.productId]);
  }
  const m = await q1(
    `INSERT INTO stock_movements (product_id, warehouse_id, type, quantity, unit_cost, project_id, ref_type, ref_id, transfer_id, note, user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [o.productId, o.warehouseId, o.type, o.qty, unitCost, o.projectId ?? null, o.refType ?? null, o.refId ?? null, o.transferId ?? null, o.note ?? null, o.userId ?? null], c);
  return { id: m.id, unitCost };
}

/** Issue material out of a warehouse, to a project / maintenance / visit, with serial tracking and costing journal. */
export async function issueMaterial(c: Db, o: { productId: number; warehouseId: number; qty: number; projectId?: number | null; refType: string; refId?: number | null; userId?: number | null; note?: string; serials?: string[]; customerId?: number | null; systemId?: number | null }) {
  if (!(o.qty > 0)) throw bad("Quantity must be positive");
  const p = await q1("SELECT id, sku, track_serial, warranty_months FROM products WHERE id=$1", [o.productId], c);
  if (!p) throw new ApiError(404, "Product not found");
  const serials = (o.serials ?? []).map((s) => s.trim()).filter(Boolean);
  if (p.trackSerial && serials.length !== o.qty) throw bad(`Product ${p.sku} requires ${o.qty} serial number(s) (got ${serials.length})`);
  const mv = await moveStock(c, { productId: o.productId, warehouseId: o.warehouseId, type: "issue", qty: -o.qty, projectId: o.projectId, refType: o.refType, refId: o.refId, userId: o.userId, note: o.note });
  for (const s of serials) {
    const r = await q1("SELECT id, status, warehouse_id FROM serial_numbers WHERE product_id=$1 AND serial=$2", [o.productId, s], c);
    if (!r || r.status !== "in_stock" || r.warehouseId !== o.warehouseId) throw bad(`Serial ${s} is not available in this warehouse`);
    await c.query(
      `UPDATE serial_numbers SET status='installed', project_id=$1, customer_id=COALESCE($2, customer_id), system_id=COALESCE($3, system_id), warehouse_id=NULL,
         warranty_start=COALESCE(warranty_start, CURRENT_DATE), warranty_end=COALESCE(warranty_end, CURRENT_DATE + ($4::int * interval '1 month')) WHERE id=$5`,
      [o.projectId ?? null, o.customerId ?? null, o.systemId ?? null, p.warrantyMonths ?? 0, r.id]);
  }
  const amount = r2(o.qty * mv.unitCost);
  if (amount > 0) {
    await postEntry(c, {
      description: `Material issue ${p.sku} × ${o.qty}`, sourceType: "stock_issue", sourceId: mv.id, userId: o.userId,
      lines: [
        { account: o.projectId ? "cogs" : o.refType === "production_order" ? "wip" : o.refType === "manual" ? "inventory_adj" : "maint_exp", debit: amount, projectId: o.projectId },
        { account: "inventory", credit: amount, projectId: o.projectId },
      ],
    });
  }
  if (o.projectId) {
    await c.query("UPDATE project_bom SET issued_qty = issued_qty + $1 WHERE id = (SELECT id FROM project_bom WHERE project_id=$2 AND product_id=$3 ORDER BY id LIMIT 1)", [o.qty, o.projectId, o.productId]);
  }
  return mv;
}

const SALES_TABLE: Record<string, string> = { quote: "quotes", order: "sales_orders", invoice: "invoices", proforma: "proforma_invoices" };
export const salesTable = (docType: string) => {
  const t = SALES_TABLE[docType];
  if (!t) throw bad("Unknown document type");
  return t;
};

export async function recalcSales(c: Db, docType: string, docId: number) {
  const t = salesTable(docType);
  const h = await q1(`SELECT discount_amount, tax_rate FROM ${t} WHERE id=$1`, [docId], c);
  const s = await q1("SELECT COALESCE(SUM(line_total),0) AS s FROM sales_lines WHERE doc_type=$1 AND doc_id=$2", [docType, docId], c);
  const subtotal = r2(num(s.s));
  const taxable = Math.max(0, subtotal - num(h.discountAmount));
  const tax = r2((taxable * num(h.taxRate)) / 100);
  await c.query(`UPDATE ${t} SET subtotal=$1, tax_amount=$2, total=$3 WHERE id=$4`, [subtotal, tax, r2(taxable + tax), docId]);
}

const PUR_TABLE: Record<string, string> = { request: "purchase_requests", quote: "supplier_quotes", order: "purchase_orders" };
export const purTable = (docType: string) => {
  const t = PUR_TABLE[docType];
  if (!t) throw bad("Unknown document type");
  return t;
};

export async function recalcPurchase(c: Db, docType: string, docId: number) {
  const t = purTable(docType);
  const s = await q1("SELECT COALESCE(SUM(line_total),0) AS s FROM purchase_lines WHERE doc_type=$1 AND doc_id=$2", [docType, docId], c);
  const subtotal = r2(num(s.s));
  if (docType === "order") {
    const h = await q1("SELECT tax_rate FROM purchase_orders WHERE id=$1", [docId], c);
    const tax = r2((subtotal * num(h.taxRate)) / 100);
    await c.query("UPDATE purchase_orders SET subtotal=$1, tax_amount=$2, total=$3 WHERE id=$4", [subtotal, tax, r2(subtotal + tax), docId]);
  } else {
    await c.query(`UPDATE ${t} SET total=$1 WHERE id=$2`, [subtotal, docId]);
  }
}

export async function notifyUsers(c: Db, opts: { userIds?: number[]; roles?: string[]; permission?: string; branchId?: number | null; type: string; severity?: string; title: string; titleAr: string; body?: string; bodyAr?: string; link?: string; dedupe?: string }) {
  const ids = new Set<number>(opts.userIds ?? []);
  // Branch scoping for role/permission-derived recipients (explicit userIds always kept):
  // branchId number → that branch + HQ (branch_id IS NULL); branchId null → HQ only; undefined → everyone.
  const branchFilter = opts.branchId === undefined ? "" : opts.branchId === null ? " AND u.branch_id IS NULL" : " AND (u.branch_id = $2 OR u.branch_id IS NULL)";
  const branchParams = (base: unknown[]) => (opts.branchId == null || opts.branchId === undefined ? base : [...base, opts.branchId]);
  if (opts.roles?.length) {
    const rows = await q(`SELECT u.id FROM users u WHERE u.is_active AND u.role_key = ANY($1)${branchFilter.replaceAll("u.branch_id", "u.branch_id")}`, branchParams([opts.roles]), c);
    rows.forEach((r: any) => ids.add(r.id));
  }
  if (opts.permission) {
    const [mod, act] = opts.permission.split(".");
    const rows = await q(
      `SELECT u.id FROM users u JOIN roles r ON r.key = u.role_key
        WHERE u.is_active AND ( (r.permissions ? '*' OR r.permissions ? $1 OR u.grants ? $1) AND NOT (u.denies ? $1) )${branchFilter}`, branchParams([`${mod}.${act}`]), c);
    rows.forEach((r: any) => ids.add(r.id));
  }
  for (const id of ids) {
    await c.query(
      `INSERT INTO notifications (user_id, type, severity, title, title_ar, body, body_ar, link, dedupe_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (user_id, dedupe_key) DO NOTHING`,
      [id, opts.type, opts.severity ?? "info", opts.title, opts.titleAr, opts.body ?? null, opts.bodyAr ?? null, opts.link ?? null, opts.dedupe ?? null]);
  }
}

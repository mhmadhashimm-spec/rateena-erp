import type { PoolClient } from "pg";
import { q, q1, num, r2, today } from "@/lib/sql";
import { ApiError, getSetting } from "@/lib/auth";
import { bad, issueMaterial, moveStock, nextNumber, postEntry, recalcPurchase, recalcSales, purTable, salesTable, stockOf } from "@/lib/posting";
import { submitForApproval, decide, APPROVABLE } from "@/lib/workflow";
import { generateDueMaintenance, runAutomation } from "@/lib/automation";
import { ADMIN_ACTIONS } from "@/lib/admin-actions";
import { assertCanSeeBranch, assertPriceBand, assertWarehouseAccess, priceUnlimited, scopedBranchId, stampBranch, walkinCustomer, type BranchUser } from "@/lib/branch";

export interface AX { c: PoolClient; user: { id: number; name: string; roleKey: string; perms?: string[]; branchId?: number | null; sessionBranchId?: number | null; priceIncreasePct?: number | null }; body: any; ip: string }
export interface ActionDef { perm?: string | null | ((b: any) => string); notx?: boolean; run: (x: AX) => Promise<any> }

const int = (v: any, label = "id") => {
  const n = parseInt(String(v), 10);
  if (!Number.isFinite(n)) throw bad(`${label} is required`);
  return n;
};
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const TRANS: Record<string, { perm: string; table: string; map: Record<string, string[]> }> = {
  quotes: { perm: "sales.update", table: "quotes", map: { approved: ["sent"], sent: ["accepted", "rejected", "expired"], draft: ["expired"], accepted: ["expired"] } },
  sales_orders: { perm: "sales.update", table: "sales_orders", map: { draft: ["confirmed", "cancelled"], confirmed: ["in_progress", "cancelled"], in_progress: ["completed"] } },
  purchase_orders: { perm: "procurement.update", table: "purchase_orders", map: { draft: ["cancelled"], approved: ["sent", "cancelled"], sent: ["cancelled"] } },
  purchase_requests: { perm: "procurement.update", table: "purchase_requests", map: { draft: ["cancelled"], approved: ["cancelled"] } },
};

async function designCalc(c: PoolClient, p: any, panelProductId?: number) {
  const loads = await q("SELECT * FROM project_loads WHERE project_id=$1", [p.id], c);
  const connectedW = loads.reduce((s: number, l: any) => s + num(l.watts) * l.quantity, 0);
  const dailyKwh = r2(loads.reduce((s: number, l: any) => s + (num(l.watts) * l.quantity * num(l.hoursPerDay)) / 1000, 0));
  const peakKw = r2(loads.reduce((s: number, l: any) => s + (num(l.watts) * l.quantity * num(l.surgeFactor || 1)) / 1000, 0));
  const daily = dailyKwh > 0 ? dailyKwh : num(p.dailyConsumptionKwh);
  const sun = num(p.peakSunHours) || 5.5, eff = num(p.systemEfficiency) || 0.78;
  const requiredKw = daily > 0 ? r2(daily / (sun * eff)) : num(p.capacityKw);
  const panel = panelProductId
    ? await q1("SELECT * FROM products WHERE id=$1", [panelProductId], c)
    : await q1("SELECT * FROM products WHERE category='panel' AND is_active AND power_w>0 ORDER BY power_w DESC, id LIMIT 1", [], c);
  const panelW = panel ? num(panel.powerW) || 550 : 550;
  const panels = requiredKw > 0 ? Math.ceil((requiredKw * 1000) / panelW) : 0;
  const actualKw = r2((panels * panelW) / 1000);
  const offgrid = p.systemType !== "on_grid";
  const inverterKw = r2(offgrid ? Math.max(peakKw * 1.25, actualKw / 1.2) : actualKw / 1.2);
  const batteryKwh = offgrid ? r2((daily * (num(p.autonomyDays) || 1)) / 0.8) : 0;
  return { connectedW, dailyKwh: daily, peakKw, requiredKw, panels, panelW, actualKw, inverterKw, batteryKwh,
    annualProductionKwh: Math.round(actualKw * sun * eff * 365), panelProductId: panel?.id ?? null, loadsCount: loads.length };
}

async function generateBom(c: PoolClient, p: any, d: Awaited<ReturnType<typeof designCalc>>) {
  await c.query("DELETE FROM project_bom WHERE project_id=$1 AND notes='auto-design' AND issued_qty=0", [p.id]);
  const missing: string[] = [];
  const add = async (prod: any, qty: number) => {
    if (!prod || qty <= 0) return;
    await c.query("INSERT INTO project_bom (project_id, product_id, quantity, unit_cost, unit_price, notes) VALUES ($1,$2,$3,$4,$5,'auto-design')", [p.id, prod.id, qty, prod.costPrice, prod.salePrice]);
  };
  if (d.panelProductId && d.panels > 0) await add(await q1("SELECT * FROM products WHERE id=$1", [d.panelProductId], c), d.panels); else if (d.panels > 0) missing.push("panel");
  if (d.inverterKw > 0) {
    const w = d.inverterKw * 1000;
    const inv = (await q1("SELECT * FROM products WHERE category='inverter' AND is_active AND power_w >= $1 ORDER BY power_w LIMIT 1", [w], c))
      ?? (await q1("SELECT * FROM products WHERE category='inverter' AND is_active AND power_w > 0 ORDER BY power_w DESC LIMIT 1", [], c));
    if (inv) await add(inv, Math.max(1, Math.ceil(w / num(inv.powerW)))); else missing.push("inverter");
  }
  if (d.batteryKwh > 0) {
    const b = await q1("SELECT * FROM products WHERE category='battery' AND is_active AND capacity_kwh > 0 ORDER BY capacity_kwh DESC LIMIT 1", [], c);
    if (b) await add(b, Math.ceil(d.batteryKwh / num(b.capacityKwh))); else missing.push("battery");
  }
  if (p.systemType !== "on_grid") {
    const ctl = await q1("SELECT * FROM products WHERE category='controller' AND is_active ORDER BY id LIMIT 1", [], c);
    if (ctl) await add(ctl, 1);
  }
  for (const [cat, qty] of [["structure", d.panels], ["cable", d.panels * 6], ["protection", 1]] as [string, number][]) {
    const pr = await q1("SELECT * FROM products WHERE category=$1 AND is_active ORDER BY id LIMIT 1", [cat], c);
    if (pr) await add(pr, qty); else if (qty > 0) missing.push(cat);
  }
  await c.query("UPDATE projects SET estimated_cost = COALESCE((SELECT SUM(quantity*unit_cost) FROM project_bom WHERE project_id=$1),0) WHERE id=$1", [p.id]);
  return missing;
}

async function insertLines(c: PoolClient, kind: "sales" | "purchase", docType: string, docId: number, lines: any[]) {
  let i = 0;
  for (const l of lines) {
    const qty = num(l.quantity), price = num(l.unitPrice), disc = num(l.discountPct);
    if (!String(l.description ?? "").trim()) throw bad("Each line needs a description");
    if (qty <= 0) throw bad("Line quantity must be greater than zero");
    if (price < 0 || disc < 0 || disc > 100) throw bad("Invalid price or discount");
    const total = r2(qty * price * (1 - disc / 100));
    if (kind === "sales")
      await c.query("INSERT INTO sales_lines (doc_type, doc_id, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [docType, docId, l.productId || null, String(l.description).trim(), qty, price, l.listPrice != null ? num(l.listPrice) : null, disc, total, i++]);
    else
      await c.query("INSERT INTO purchase_lines (doc_type, doc_id, product_id, description, quantity, unit_price, list_price, line_total, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [docType, docId, l.productId || null, String(l.description).trim(), qty, price, l.listPrice != null ? num(l.listPrice) : null, total, i++]);
  }
}

async function receiveSerials(c: PoolClient, productId: number, warehouseId: number, serials: string[], receiptId: number, warrantyMonths: number) {
  for (const s of serials) {
    await c.query("INSERT INTO serial_numbers (product_id, serial, warehouse_id, status, receipt_id) VALUES ($1,$2,$3,'in_stock',$4)", [productId, s, warehouseId, receiptId]);
  }
  void warrantyMonths;
}

/** Posts the sales journal + commission for a draft invoice and marks it issued. Shared by invoice.issue and sale.quickCash. */
async function issueInvoiceCore(c: PoolClient, user: { id: number; perms?: string[] }, inv: any, opts?: { skipCredit?: boolean }) {
  const total = num(inv.total), tax = num(inv.taxAmount);
  // Credit limit: block issuing when the customer's outstanding balance would exceed their limit.
  // Users with finance.approve (incl. super admin) may override; quick cash sales are prepaid and skip it.
  if (!opts?.skipCredit && inv.customerId) {
    const cust = await q1("SELECT credit_limit FROM customers WHERE id=$1", [inv.customerId], c);
    const limit = num(cust?.creditLimit ?? cust?.credit_limit);
    if (limit > 0) {
      const out = await q1("SELECT COALESCE(SUM(total-paid_amount),0) AS s FROM invoices WHERE customer_id=$1 AND status IN ('issued','partial')", [inv.customerId], c);
      const outstanding = num(out?.s);
      const perms = user.perms ?? [];
      const canOverride = perms.includes("*") || perms.includes("finance.approve");
      if (!canOverride && outstanding + total > limit + 0.004) {
        throw bad(`Credit limit exceeded: outstanding ${r2(outstanding)} + this invoice ${r2(total)} > customer's limit ${r2(limit)}. This invoice can only be issued by an account with finance approval rights.`, "credit_limit");
      }
    }
  }
  const je = await postEntry(c, {
    date: inv.issueDate, description: `Sales invoice ${inv.number}`, sourceType: "invoice", sourceId: inv.id, userId: user.id,
    lines: [
      { account: "ar", debit: total, projectId: inv.projectId },
      { account: "sales", credit: r2(total - tax), projectId: inv.projectId },
      { account: "vat_out", credit: tax },
    ],
  });
  await c.query("UPDATE invoices SET status='issued', journal_entry_id=$1 WHERE id=$2", [je, inv.id]);
  const rate = num(await getSetting("commission_rate", 0));
  if (inv.salesRepId && rate > 0) {
    const base = r2(total - tax);
    await c.query(
      `INSERT INTO commissions (user_id, invoice_id, base_amount, rate, amount) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (invoice_id) DO NOTHING`,
      [inv.salesRepId, inv.id, base, rate, r2((base * rate) / 100)]);
  }
  if (inv.orderId) await c.query("UPDATE sales_orders SET status='in_progress' WHERE id=$1 AND status='confirmed'", [inv.orderId]);
  return je;
}

export const ACTIONS: Record<string, ActionDef> = {
  /* ---------- documents / lines ---------- */
  "doc.saveLines": {
    perm: (b) => (b.kind === "sales" ? "sales.update" : "procurement.update"),
    run: async ({ c, user, body }) => {
      const { kind, docType, lines, header } = body;
      const docId = int(body.docId);
      if (!Array.isArray(lines)) throw bad("Lines are required");
      const t = kind === "sales" ? salesTable(docType) : purTable(docType);
      const h = await q1(`SELECT * FROM ${t} WHERE id=$1 FOR UPDATE`, [docId], c);
      if (!h) throw new ApiError(404, "Document not found");
      const editable = kind === "sales" || docType !== "quote" ? h.status === "draft" : h.status !== "selected";
      if (!editable) throw new ApiError(409, "Document is locked and cannot be modified", "locked");
      if (kind === "sales") {
        const bu = user as BranchUser;
        assertCanSeeBranch(bu, h.branchId, "strict");
        // Price-band enforcement (floor = list price; cap = list + seller's %).
        // Unlimited users (admin/owner) skip it; free lines are admin-only.
        const { floorsTotal } = await assertPriceBand(c as any, bu, lines);
        const headerDisc = Math.max(0, num(header?.discountAmount));
        const sub = lines.reduce((s: number, l: any) => s + r2(num(l.quantity) * num(l.unitPrice) * (1 - num(l.discountPct) / 100)), 0);
        if (!priceUnlimited(bu) && sub - headerDisc < floorsTotal - 0.005)
          throw bad(`Overall discount pushes the total below the list-price floor (${r2(floorsTotal)}). Sellers cannot sell below the list price.`);
        if (h.branchId == null) {
          const sb = scopedBranchId(bu);
          if (sb != null) await c.query(`UPDATE ${t} SET branch_id=$1 WHERE id=$2`, [sb, docId]);
        }
      }
      if (kind === "sales" && header) await c.query(`UPDATE ${t} SET discount_amount=$1, tax_rate=$2 WHERE id=$3`, [Math.max(0, num(header.discountAmount)), Math.max(0, num(header.taxRate)), docId]);
      if (kind === "purchase" && docType === "order" && header) await c.query("UPDATE purchase_orders SET tax_rate=$1 WHERE id=$2", [Math.max(0, num(header.taxRate)), docId]);
      await c.query(`DELETE FROM ${kind === "sales" ? "sales_lines" : "purchase_lines"} WHERE doc_type=$1 AND doc_id=$2`, [docType, docId]);
      await insertLines(c, kind, docType, docId, lines);
      if (kind === "sales") await recalcSales(c, docType, docId); else await recalcPurchase(c, docType, docId);
      return { ok: true };
    },
  },
  "doc.transition": {
    perm: (b) => TRANS[b.resource]?.perm ?? "admin.delete",
    run: async ({ c, body }) => {
      const T = TRANS[body.resource];
      if (!T) throw bad("Unsupported");
      const id = int(body.id), to = String(body.to);
      const row = await q1(`SELECT * FROM ${T.table} WHERE id=$1 FOR UPDATE`, [id], c);
      if (!row) throw new ApiError(404, "Not found");
      if (!(T.map[row.status] ?? []).includes(to)) throw bad(`Cannot change status from '${row.status}' to '${to}'`);
      if (["confirmed", "sent"].includes(to) && "total" in row && num(row.total) <= 0) throw bad("Document has no value. Add line items first.");
      await c.query(`UPDATE ${T.table} SET status=$1 WHERE id=$2`, [to, id]);
      return { ok: true };
    },
  },
  "approval.submit": {
    perm: (b) => APPROVABLE[b.entityType]?.perm ?? "admin.delete",
    run: async ({ c, user, body }) => submitForApproval(c, String(body.entityType), int(body.id), user),
  },
  "approval.decide": {
    perm: "approvals.read",
    run: async ({ c, user, body }) => decide(c, int(body.requestId, "requestId"), user, !!body.approve, body.comment),
  },
  "quote.convert": {
    perm: "sales.create",
    run: async ({ c, user, body }) => {
      const quote = await q1("SELECT * FROM quotes WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!quote) throw new ApiError(404, "Quote not found");
      assertCanSeeBranch(user as BranchUser, quote.branchId, "strict");
      if (!["approved", "sent", "accepted"].includes(quote.status)) throw bad("Quote must be approved, sent or accepted before conversion");
      const number = await nextNumber(c, "SO");
      const o = await q1(
        `INSERT INTO sales_orders (number, customer_id, branch_id, quote_id, project_id, status, order_date, discount_amount, tax_rate, sales_rep_id, notes)
         VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9,$10) RETURNING id`,
        [number, quote.customerId, stampBranch(user as BranchUser, quote.branchId), quote.id, quote.projectId, today(), quote.discountAmount, quote.taxRate, quote.salesRepId ?? user.id, quote.notes], c);
      await c.query(
        `INSERT INTO sales_lines (doc_type, doc_id, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order)
         SELECT 'order', $1, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order FROM sales_lines WHERE doc_type='quote' AND doc_id=$2`, [o.id, quote.id]);
      await recalcSales(c, "order", o.id);
      await c.query("UPDATE quotes SET status='converted' WHERE id=$1", [quote.id]);
      if (quote.projectId) await c.query("UPDATE projects SET contract_value = (SELECT total FROM sales_orders WHERE id=$1) WHERE id=$2 AND contract_value = 0", [o.id, quote.projectId]);
      return { id: o.id };
    },
  },
  "order.toInvoice": {
    perm: "sales.create",
    run: async ({ c, user, body }) => {
      const o = await q1("SELECT * FROM sales_orders WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!o) throw new ApiError(404, "Order not found");
      assertCanSeeBranch(user as BranchUser, o.branchId, "strict");
      if (!["confirmed", "in_progress", "completed"].includes(o.status)) throw bad("Order must be confirmed before invoicing");
      const net = num(o.subtotal) - num(o.discountAmount);
      const prev = await q1("SELECT COUNT(*)::int AS n, COALESCE(SUM(subtotal - discount_amount),0) AS s FROM invoices WHERE order_id=$1 AND status <> 'void'", [o.id], c);
      const remaining = r2(net - num(prev.s));
      if (remaining <= 0.009) throw bad("This order has already been fully invoiced");
      const pct = body.percent ? num(body.percent) : 0;
      const terms = await getSetting("invoice_terms_days", 30);
      const number = await nextNumber(c, "INV");
      const full = !pct && prev.n === 0;
      const inv = await q1(
        `INSERT INTO invoices (number, customer_id, branch_id, order_id, project_id, status, issue_date, due_date, discount_amount, tax_rate, sales_rep_id, notes)
         VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9,$10,$11) RETURNING id`,
        [number, o.customerId, stampBranch(user as BranchUser, o.branchId), o.id, o.projectId, today(), addDays(today(), terms), full ? o.discountAmount : 0, o.taxRate, o.salesRepId, o.notes], c);
      if (full) {
        await c.query(
          `INSERT INTO sales_lines (doc_type, doc_id, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order)
           SELECT 'invoice', $1, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order FROM sales_lines WHERE doc_type='order' AND doc_id=$2`, [inv.id, o.id]);
      } else {
        const amount = pct ? r2((net * pct) / 100) : remaining;
        if (amount > remaining + 0.01) throw bad(`Amount exceeds the remaining un-invoiced balance (${remaining})`);
        await insertLines(c, "sales", "invoice", inv.id, [{ description: `${pct ? pct + "% progress billing" : "Remaining balance"} — order ${o.number}`, quantity: 1, unitPrice: amount }]);
      }
      await recalcSales(c, "invoice", inv.id);
      return { id: inv.id };
    },
  },
  "invoice.issue": {
    perm: "sales.update",
    run: async ({ c, user, body }) => {
      const inv = await q1("SELECT * FROM invoices WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!inv) throw new ApiError(404, "Invoice not found");
      assertCanSeeBranch(user as BranchUser, inv.branchId, "strict");
      if (inv.status !== "draft") throw bad("Only draft invoices can be issued");
      if (!(num(inv.total) > 0)) throw bad("Invoice total must be greater than zero");
      await issueInvoiceCore(c, user, inv);
      return { ok: true };
    },
  },
  "invoice.void": {
    perm: "sales.approve",
    run: async ({ c, user, body }) => {
      const inv = await q1("SELECT * FROM invoices WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!inv) throw new ApiError(404, "Invoice not found");
      assertCanSeeBranch(user as BranchUser, inv.branchId, "strict");
      if (!["issued"].includes(inv.status) || num(inv.paidAmount) > 0) throw bad("Only issued invoices with no payments can be voided (void payments first)");
      const lines = await q("SELECT * FROM journal_lines WHERE entry_id=$1", [inv.journalEntryId], c);
      await postEntry(c, {
        description: `Void invoice ${inv.number}`, sourceType: "invoice_void", sourceId: inv.id, userId: user.id,
        lines: lines.map((l: any) => ({ account: l.accountId, debit: num(l.credit), credit: num(l.debit), projectId: l.projectId })),
      });
      await c.query("UPDATE invoices SET status='void' WHERE id=$1", [inv.id]);
      await c.query("DELETE FROM commissions WHERE invoice_id=$1 AND status <> 'paid'", [inv.id]);
      return { ok: true };
    },
  },
  /**
   * Quick cash sale for walk-in customers: no customer record needed.
   * Creates the invoice on the branch walk-in customer (optional name/phone
   * kept on the invoice for warranty), issues it, records full payment and
   * issues stock (with serials when tracked) — all in one transaction.
   */
  "sale.quickCash": {
    perm: "sales.create",
    run: async ({ c, user, body }) => {
      const bu = user as BranchUser;
      const warehouseId = int(body.warehouseId, "Warehouse");
      const wh = await assertWarehouseAccess(c as any, bu, warehouseId);
      const branchId = scopedBranchId(bu) ?? wh.branchId ?? null;
      const lines: any[] = Array.isArray(body.lines) ? body.lines : [];
      if (!lines.length) throw bad("Add at least one product line");
      const acc = await q1("SELECT id, subtype FROM accounts WHERE id=$1", [int(body.accountId, "Cash/bank account")], c);
      if (!acc || !["cash", "bank"].includes(acc.subtype)) throw bad("Select a cash or bank account");
      for (const l of lines) {
        if (l.productId && !String(l.description ?? "").trim()) {
          const p = await q1("SELECT sku, name FROM products WHERE id=$1", [int(l.productId)], c);
          if (p) l.description = `${p.name} (${p.sku})`;
        }
      }
      const { floorsTotal } = await assertPriceBand(c as any, bu, lines);
      const headerDisc = Math.max(0, num(body.discountAmount));
      const sub = lines.reduce((s: number, l: any) => s + r2(num(l.quantity) * num(l.unitPrice) * (1 - num(l.discountPct) / 100)), 0);
      if (!priceUnlimited(bu) && sub - headerDisc < floorsTotal - 0.005)
        throw bad(`Overall discount pushes the total below the list-price floor (${r2(floorsTotal)}). Sellers cannot sell below the list price.`);
      const walk = await walkinCustomer(c as any, branchId);
      const terms = await getSetting("invoice_terms_days", 30);
      const taxRate = body.taxRate != null && body.taxRate !== "" ? Math.max(0, num(body.taxRate)) : num(await getSetting("tax_rate", 0));
      const number = await nextNumber(c, "INV");
      const inv = await q1(
        `INSERT INTO invoices (number, customer_id, branch_id, walkin_name, walkin_phone, status, issue_date, due_date, discount_amount, tax_rate, sales_rep_id, notes)
         VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9,$10,$11) RETURNING *`,
        [number, walk.id, branchId, String(body.walkinName ?? "").trim() || null, String(body.walkinPhone ?? "").trim() || null,
         today(), addDays(today(), terms), headerDisc, taxRate, user.id, body.notes || "Quick cash sale"], c);
      await insertLines(c, "sales", "invoice", inv.id, lines);
      await recalcSales(c, "invoice", inv.id);
      const fresh = await q1("SELECT * FROM invoices WHERE id=$1", [inv.id], c);
      if (!(num(fresh.total) > 0)) throw bad("Invoice total must be greater than zero");
      await issueInvoiceCore(c, user, fresh, { skipCredit: true });
      const total = num(fresh.total);
      const payNum = await nextNumber(c, "PAY");
      const p = await q1(
        `INSERT INTO payments (number, direction, customer_id, invoice_id, account_id, amount, method, payment_date, reference, notes, created_by)
         VALUES ($1,'in',$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [payNum, walk.id, inv.id, acc.id, total, body.method || "cash", today(), null, "Quick cash sale", user.id], c);
      const pje = await postEntry(c, {
        date: today(), description: `Quick sale receipt ${payNum} for invoice ${number}`, sourceType: "payment", sourceId: p.id, userId: user.id,
        lines: [{ account: acc.id, debit: total }, { account: "ar", credit: total }],
      });
      await c.query("UPDATE payments SET journal_entry_id=$1 WHERE id=$2", [pje, p.id]);
      await c.query("UPDATE invoices SET paid_amount=$1, status='paid' WHERE id=$2", [total, inv.id]);
      for (const l of lines) {
        if (!l.productId) continue;
        const serials = Array.isArray(l.serials) ? l.serials.map((s: any) => String(s).trim()).filter(Boolean) : [];
        await issueMaterial(c, { productId: int(l.productId), warehouseId, qty: num(l.quantity), refType: "invoice", refId: inv.id, userId: user.id, note: `Quick sale ${number}`, serials, customerId: walk.id });
      }
      return { id: inv.id, number };
    },
  },
  "order.toProforma": {
    perm: "sales.create",
    run: async ({ c, user, body }) => {
      const o = await q1("SELECT * FROM sales_orders WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!o) throw new ApiError(404, "Sales order not found");
      assertCanSeeBranch(user as BranchUser, o.branchId, "strict");
      if (!["draft", "confirmed", "in_progress", "completed"].includes(o.status)) throw bad("Cancelled orders cannot be converted to a proforma invoice");
      const pct = num(body.percent);
      if (pct < 0 || pct > 100) throw bad("Percent must be between 0 and 100");
      const days = Math.min(365, Math.max(1, Math.round(num(body.days)) || 30));
      const number = await nextNumber(c, "PF");
      const pf = await q1(
        `INSERT INTO proforma_invoices (number, customer_id, branch_id, order_id, quote_id, project_id, status, issue_date, valid_until, discount_amount, tax_rate, sales_rep_id, notes)
         VALUES ($1,$2,$3,$4,$5,$6,'draft',$7,$8,$9,$10,$11,$12) RETURNING id`,
        [number, o.customerId, stampBranch(user as BranchUser, o.branchId), o.id, o.quoteId, o.projectId, today(), addDays(today(), days), pct ? 0 : o.discountAmount, o.taxRate, o.salesRepId ?? user.id, body.notes ?? o.notes], c);
      if (!pct) {
        await c.query(
          `INSERT INTO sales_lines (doc_type, doc_id, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order)
           SELECT 'proforma', $1, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order FROM sales_lines WHERE doc_type='order' AND doc_id=$2`, [pf.id, o.id]);
      } else {
        const net = num(o.subtotal) - num(o.discountAmount);
        const amount = r2((net * pct) / 100);
        if (!(amount > 0)) throw bad("Proforma amount must be greater than zero");
        await insertLines(c, "sales", "proforma", pf.id, [{ description: `${pct}% progress billing — order ${o.number}`, quantity: 1, unitPrice: amount }]);
      }
      await recalcSales(c, "proforma", pf.id);
      return { id: pf.id };
    },
  },
  "quote.toProforma": {
    perm: "sales.create",
    run: async ({ c, user, body }) => {
      const qt = await q1("SELECT * FROM quotes WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!qt) throw new ApiError(404, "Quotation not found");
      assertCanSeeBranch(user as BranchUser, qt.branchId, "strict");
      if (!["draft", "pending_approval", "approved", "sent", "accepted"].includes(qt.status)) throw bad("This quotation can no longer be converted to a proforma invoice");
      const pct = num(body.percent);
      if (pct < 0 || pct > 100) throw bad("Percent must be between 0 and 100");
      const days = Math.min(365, Math.max(1, Math.round(num(body.days)) || 30));
      const number = await nextNumber(c, "PF");
      const pf = await q1(
        `INSERT INTO proforma_invoices (number, customer_id, branch_id, quote_id, project_id, status, issue_date, valid_until, discount_amount, tax_rate, sales_rep_id, notes, terms)
         VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [number, qt.customerId, stampBranch(user as BranchUser, qt.branchId), qt.id, qt.projectId, today(), addDays(today(), days), pct ? 0 : qt.discountAmount, qt.taxRate, qt.salesRepId ?? user.id, body.notes ?? qt.notes, qt.terms], c);
      if (!pct) {
        await c.query(
          `INSERT INTO sales_lines (doc_type, doc_id, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order)
           SELECT 'proforma', $1, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order FROM sales_lines WHERE doc_type='quote' AND doc_id=$2`, [pf.id, qt.id]);
      } else {
        const net = num(qt.subtotal) - num(qt.discountAmount);
        const amount = r2((net * pct) / 100);
        if (!(amount > 0)) throw bad("Proforma amount must be greater than zero");
        await insertLines(c, "sales", "proforma", pf.id, [{ description: `${pct}% progress billing — quotation ${qt.number}`, quantity: 1, unitPrice: amount }]);
      }
      await recalcSales(c, "proforma", pf.id);
      return { id: pf.id };
    },
  },
  "invoice.toProforma": {
    perm: "sales.create",
    run: async ({ c, user, body }) => {
      const inv = await q1("SELECT * FROM invoices WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!inv) throw new ApiError(404, "Invoice not found");
      assertCanSeeBranch(user as BranchUser, inv.branchId, "strict");
      if (inv.status !== "draft") throw bad("Only draft invoices can be converted to a proforma invoice");
      const pct = num(body.percent);
      if (pct < 0 || pct > 100) throw bad("Percent must be between 0 and 100");
      const days = Math.min(365, Math.max(1, Math.round(num(body.days)) || 30));
      const number = await nextNumber(c, "PF");
      const pf = await q1(
        `INSERT INTO proforma_invoices (number, customer_id, branch_id, order_id, invoice_id, project_id, status, issue_date, valid_until, discount_amount, tax_rate, sales_rep_id, notes)
         VALUES ($1,$2,$3,$4,$5,$6,'draft',$7,$8,$9,$10,$11,$12) RETURNING id`,
        [number, inv.customerId, stampBranch(user as BranchUser, inv.branchId), inv.orderId, inv.id, inv.projectId, today(), addDays(today(), days), pct ? 0 : inv.discountAmount, inv.taxRate, inv.salesRepId ?? user.id, body.notes ?? inv.notes], c);
      if (!pct) {
        await c.query(
          `INSERT INTO sales_lines (doc_type, doc_id, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order)
           SELECT 'proforma', $1, product_id, description, quantity, unit_price, list_price, discount_pct, line_total, sort_order FROM sales_lines WHERE doc_type='invoice' AND doc_id=$2`, [pf.id, inv.id]);
      } else {
        const net = num(inv.subtotal) - num(inv.discountAmount);
        const amount = r2((net * pct) / 100);
        if (!(amount > 0)) throw bad("Proforma amount must be greater than zero");
        await insertLines(c, "sales", "proforma", pf.id, [{ description: `${pct}% progress billing — invoice ${inv.number}`, quantity: 1, unitPrice: amount }]);
      }
      await recalcSales(c, "proforma", pf.id);
      return { id: pf.id };
    },
  },
  "proforma.issue": {
    perm: "sales.update",
    run: async ({ c, user, body }) => {
      const pf = await q1("SELECT * FROM proforma_invoices WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!pf) throw new ApiError(404, "Proforma invoice not found");
      assertCanSeeBranch(user as BranchUser, pf.branchId, "strict");
      if (pf.status !== "draft") throw bad("Only draft proforma invoices can be issued");
      if (!(num(pf.total) > 0)) throw bad("Proforma invoice total must be greater than zero");
      await c.query("UPDATE proforma_invoices SET status='issued' WHERE id=$1", [pf.id]);
      return { ok: true };
    },
  },
  "proforma.void": {
    perm: "sales.approve",
    run: async ({ c, user, body }) => {
      const pf = await q1("SELECT * FROM proforma_invoices WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!pf) throw new ApiError(404, "Proforma invoice not found");
      assertCanSeeBranch(user as BranchUser, pf.branchId, "strict");
      if (!["draft", "issued"].includes(pf.status)) throw bad("This proforma invoice can no longer be voided");
      await c.query("UPDATE proforma_invoices SET status='void' WHERE id=$1", [pf.id]);
      return { ok: true };
    },
  },
  "payment.record": {
    perm: "finance.create",
    run: async ({ c, user, body }) => {
      const dir = body.direction === "out" ? "out" : "in";
      const amount = r2(num(body.amount));
      if (!(amount > 0)) throw bad("Amount must be greater than zero");
      const acc = await q1("SELECT id, subtype FROM accounts WHERE id=$1", [int(body.accountId, "Cash/bank account")], c);
      if (!acc || !["cash", "bank"].includes(acc.subtype)) throw bad("Select a cash or bank account");
      const date = body.paymentDate || today();
      const number = await nextNumber(c, "PAY");
      if (dir === "in") {
        const inv = await q1("SELECT * FROM invoices WHERE id=$1 FOR UPDATE", [int(body.invoiceId, "Invoice")], c);
        if (!inv || !["issued", "partial"].includes(inv.status)) throw bad("Invoice is not open for payment");
        assertCanSeeBranch(user as BranchUser, inv.branchId, "strict");
        const outstanding = r2(num(inv.total) - num(inv.paidAmount));
        if (amount > outstanding + 0.005) throw bad(`Amount exceeds outstanding balance (${outstanding})`);
        const p = await q1(
          `INSERT INTO payments (number, direction, customer_id, invoice_id, account_id, amount, method, payment_date, reference, notes, created_by)
           VALUES ($1,'in',$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [number, inv.customerId, inv.id, acc.id, amount, body.method || "bank_transfer", date, body.reference || null, body.notes || null, user.id], c);
        const je = await postEntry(c, {
          date, description: `Receipt ${number} for invoice ${inv.number}`, sourceType: "payment", sourceId: p.id, userId: user.id,
          lines: [{ account: acc.id, debit: amount, projectId: inv.projectId }, { account: "ar", credit: amount, projectId: inv.projectId }],
        });
        const paid = r2(num(inv.paidAmount) + amount);
        await c.query("UPDATE payments SET journal_entry_id=$1 WHERE id=$2", [je, p.id]);
        await c.query("UPDATE invoices SET paid_amount=$1, status=$2 WHERE id=$3", [paid, paid >= num(inv.total) - 0.005 ? "paid" : "partial", inv.id]);
        return { id: p.id };
      }
      const si = await q1("SELECT * FROM supplier_invoices WHERE id=$1 FOR UPDATE", [int(body.supplierInvoiceId, "Supplier invoice")], c);
      if (!si || !["posted", "partial"].includes(si.status)) throw bad("Supplier invoice is not open for payment (post it first)");
      const outstanding = r2(num(si.total) - num(si.paidAmount));
      if (amount > outstanding + 0.005) throw bad(`Amount exceeds outstanding balance (${outstanding})`);
      const p = await q1(
        `INSERT INTO payments (number, direction, supplier_id, supplier_invoice_id, account_id, amount, method, payment_date, reference, notes, created_by)
         VALUES ($1,'out',$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [number, si.supplierId, si.id, acc.id, amount, body.method || "bank_transfer", date, body.reference || null, body.notes || null, user.id], c);
      const je = await postEntry(c, {
        date, description: `Payment ${number} for supplier invoice ${si.number}`, sourceType: "payment", sourceId: p.id, userId: user.id,
        lines: [{ account: "ap", debit: amount }, { account: acc.id, credit: amount }],
      });
      const paid = r2(num(si.paidAmount) + amount);
      await c.query("UPDATE payments SET journal_entry_id=$1 WHERE id=$2", [je, p.id]);
      await c.query("UPDATE supplier_invoices SET paid_amount=$1, status=$2 WHERE id=$3", [paid, paid >= num(si.total) - 0.005 ? "paid" : "partial", si.id]);
      return { id: p.id };
    },
  },
  "payment.void": {
    perm: "finance.approve",
    run: async ({ c, user, body }) => {
      const p = await q1("SELECT * FROM payments WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!p || p.status !== "posted") throw bad("Payment cannot be voided");
      const lines = await q("SELECT * FROM journal_lines WHERE entry_id=$1", [p.journalEntryId], c);
      await postEntry(c, { description: `Void payment ${p.number}`, sourceType: "payment_void", sourceId: p.id, userId: user.id,
        lines: lines.map((l: any) => ({ account: l.accountId, debit: num(l.credit), credit: num(l.debit), projectId: l.projectId })) });
      await c.query("UPDATE payments SET status='void' WHERE id=$1", [p.id]);
      if (p.invoiceId) await c.query("UPDATE invoices SET paid_amount = paid_amount - $1, status = CASE WHEN paid_amount - $1 <= 0.005 THEN 'issued' ELSE 'partial' END WHERE id=$2", [p.amount, p.invoiceId]);
      if (p.supplierInvoiceId) await c.query("UPDATE supplier_invoices SET paid_amount = paid_amount - $1, status = CASE WHEN paid_amount - $1 <= 0.005 THEN 'posted' ELSE 'partial' END WHERE id=$2", [p.amount, p.supplierInvoiceId]);
      return { ok: true };
    },
  },
  "supplierInvoice.post": {
    perm: "procurement.update",
    run: async ({ c, user, body }) => {
      const si = await q1("SELECT * FROM supplier_invoices WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!si) throw new ApiError(404, "Not found");
      if (si.status !== "draft") throw bad("Already posted");
      const total = r2(num(si.subtotal) + num(si.taxAmount));
      if (!(total > 0)) throw bad("Invoice amount must be greater than zero");
      if (si.kind === "service" && !si.expenseAccountId) throw bad("Select an expense account for service invoices");
      const sup = await q1("SELECT payment_terms_days FROM suppliers WHERE id=$1", [si.supplierId], c);
      const je = await postEntry(c, {
        date: si.issueDate, description: `Supplier invoice ${si.number} (${si.supplierRef ?? ""})`, sourceType: "supplier_invoice", sourceId: si.id, userId: user.id,
        lines: [
          { account: si.kind === "goods" ? "inventory" : si.expenseAccountId, debit: num(si.subtotal), projectId: si.kind === "service" ? si.projectId : null },
          { account: "vat_in", debit: num(si.taxAmount) },
          { account: "ap", credit: total },
        ],
      });
      await c.query("UPDATE supplier_invoices SET status='posted', total=$1, journal_entry_id=$2, due_date=COALESCE(due_date, $3) WHERE id=$4", [total, je, addDays(si.issueDate, sup?.paymentTermsDays ?? 30), si.id]);
      return { ok: true };
    },
  },
  "lead.convert": {
    perm: "crm.create",
    run: async ({ c, user, body }) => {
      const l = await q1("SELECT * FROM leads WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!l) throw new ApiError(404, "Lead not found");
      if (l.customerId) throw bad("Lead is already converted");
      const code = await nextNumber(c, "CUS");
      const cu = await q1(
        `INSERT INTO customers (code, name, type, contact_person, phone, email, source, assigned_to, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [code, l.company || l.name, l.company ? "company" : "individual", l.company ? l.name : null, l.phone, l.email, l.source, l.assignedTo ?? user.id, l.notes], c);
      await c.query("UPDATE leads SET customer_id=$1, stage='won' WHERE id=$2", [cu.id, l.id]);
      await c.query("UPDATE interactions SET customer_id=$1 WHERE lead_id=$2 AND customer_id IS NULL", [cu.id, l.id]);
      return { id: cu.id };
    },
  },

  /* ---------- procurement ---------- */
  "supplierQuote.select": {
    perm: "procurement.update",
    run: async ({ c, body }) => {
      const sq = await q1("SELECT * FROM supplier_quotes WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!sq) throw new ApiError(404, "Not found");
      await c.query("UPDATE supplier_quotes SET status='selected' WHERE id=$1", [sq.id]);
      if (sq.requestId) await c.query("UPDATE supplier_quotes SET status='rejected' WHERE request_id=$1 AND id<>$2 AND status<>'selected'", [sq.requestId, sq.id]);
      return { ok: true };
    },
  },
  "po.fromRequest": {
    perm: "procurement.create",
    run: async ({ c, user, body }) => {
      const pr = await q1("SELECT * FROM purchase_requests WHERE id=$1 FOR UPDATE", [int(body.requestId, "requestId")], c);
      if (!pr) throw new ApiError(404, "Request not found");
      if (pr.status !== "approved") throw bad("Purchase request must be approved first");
      let supplierId = body.supplierId ? int(body.supplierId) : null;
      let lines: any[]; let quoteId: number | null = null;
      if (body.quoteId) {
        const sq = await q1("SELECT * FROM supplier_quotes WHERE id=$1", [int(body.quoteId)], c);
        if (!sq) throw new ApiError(404, "Quote not found");
        supplierId = sq.supplierId; quoteId = sq.id;
        lines = await q("SELECT * FROM purchase_lines WHERE doc_type='quote' AND doc_id=$1 ORDER BY sort_order", [sq.id], c);
        await c.query("UPDATE supplier_quotes SET status='selected' WHERE id=$1", [sq.id]);
        await c.query("UPDATE supplier_quotes SET status='rejected' WHERE request_id=$1 AND id<>$2 AND status='received'", [pr.id, sq.id]);
      } else {
        if (!supplierId) throw bad("Select a supplier or a supplier quote");
        lines = await q("SELECT * FROM purchase_lines WHERE doc_type='request' AND doc_id=$1 ORDER BY sort_order", [pr.id], c);
      }
      if (!lines.length) throw bad("No lines to order");
      const wh = body.warehouseId ? int(body.warehouseId) : (await q1("SELECT id FROM warehouses WHERE is_active ORDER BY id LIMIT 1", [], c))?.id;
      const number = await nextNumber(c, "PO");
      const po = await q1(
        `INSERT INTO purchase_orders (number, supplier_id, request_id, quote_id, project_id, warehouse_id, order_date, tax_rate, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [number, supplierId, pr.id, quoteId, pr.projectId, wh ?? null, today(), num(await getSetting("tax_rate", 0)), user.id], c);
      await insertLines(c, "purchase", "order", po.id, lines.map((l: any) => ({ productId: l.productId, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice })));
      await recalcPurchase(c, "order", po.id);
      await c.query("UPDATE purchase_requests SET status='ordered' WHERE id=$1", [pr.id]);
      return { id: po.id };
    },
  },
  "po.receive": {
    perm: "procurement.update",
    run: async ({ c, user, body }) => {
      const po = await q1("SELECT * FROM purchase_orders WHERE id=$1 FOR UPDATE", [int(body.orderId, "orderId")], c);
      if (!po) throw new ApiError(404, "PO not found");
      if (!["approved", "sent", "partial"].includes(po.status)) throw bad("Purchase order must be approved before receiving goods");
      const wh = int(body.warehouseId, "Warehouse");
      const lines: { lineId: number; qty: number; serials?: string[] }[] = (body.lines ?? []).filter((l: any) => num(l.qty) > 0);
      if (!lines.length) throw bad("Enter received quantities");
      const number = await nextNumber(c, "GRN");
      const grn = await q1("INSERT INTO goods_receipts (number, order_id, warehouse_id, receipt_date, notes, received_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [number, po.id, wh, body.date || today(), body.notes || null, user.id], c);
      for (const l of lines) {
        const pl = await q1("SELECT * FROM purchase_lines WHERE id=$1 AND doc_type='order' AND doc_id=$2 FOR UPDATE", [int(l.lineId), po.id], c);
        if (!pl) throw bad("Invalid line");
        const qty = num(l.qty);
        if (qty > num(pl.quantity) - num(pl.receivedQty) + 0.0005) throw bad(`Received quantity exceeds the ordered quantity for '${pl.description}'`);
        if (pl.productId) {
          const prod = await q1("SELECT * FROM products WHERE id=$1", [pl.productId], c);
          const serials = (l.serials ?? []).map((s: string) => s.trim()).filter(Boolean);
          if (prod.trackSerial && serials.length !== qty) throw bad(`${prod.sku}: ${qty} serial number(s) required`);
          if (!prod.trackSerial && serials.length) throw bad(`${prod.sku} does not track serial numbers`);
          const unitCost = num(pl.unitPrice);
          await moveStock(c, { productId: pl.productId, warehouseId: wh, type: "receipt", qty, unitCost, refType: "grn", refId: grn.id, userId: user.id, note: `PO ${po.number}` });
          await receiveSerials(c, pl.productId, wh, serials, grn.id, prod.warrantyMonths);
        }
        await c.query("UPDATE purchase_lines SET received_qty = received_qty + $1 WHERE id=$2", [qty, pl.id]);
      }
      const rest = await q1("SELECT COUNT(*)::int AS n FROM purchase_lines WHERE doc_type='order' AND doc_id=$1 AND quantity - received_qty > 0.0005", [po.id], c);
      await c.query("UPDATE purchase_orders SET status=$1, shipping_status=CASE WHEN $1='received' THEN 'delivered' ELSE shipping_status END WHERE id=$2", [rest.n === 0 ? "received" : "partial", po.id]);
      return { id: grn.id };
    },
  },

  /* ---------- inventory ---------- */
  "importCost.post": {
    perm: "procurement.update",
    run: async ({ c, user, body }) => {
      const ic = await q1("SELECT * FROM import_costs WHERE id=$1 FOR UPDATE", [int(body.id, "Import cost")], c);
      if (!ic) throw new ApiError(404, "Import cost not found");
      if (ic.status !== "draft") throw bad(`Import cost ${ic.number} is already ${ic.status}`);
      const amount = r2(num(ic.amount));
      if (!(amount > 0)) throw bad("Import cost amount must be positive");
      const lines = await q("SELECT * FROM purchase_lines WHERE doc_type='order' AND doc_id=$1 AND received_qty > 0 AND product_id IS NOT NULL", [ic.purchaseOrderId], c);
      if (!lines.length) throw bad("No received goods on this purchase order yet — receive the goods before posting import costs");
      // Aggregate received value per product, then keep only products still in stock:
      // import cost is capitalized onto goods on hand, never onto sold-out lines.
      const perBase = new Map<number, number>();
      for (const l of lines) perBase.set(l.productId, r2((perBase.get(l.productId) ?? 0) + num(l.receivedQty) * num(l.unitPrice)));
      const stocked: { productId: number; base: number; qty: number }[] = [];
      for (const [productId, base] of perBase) {
        const st = await q1("SELECT COALESCE(SUM(quantity),0) AS q FROM stock_movements WHERE product_id=$1", [productId], c);
        const qty = num(st?.q);
        if (qty > 0) stocked.push({ productId, base, qty });
      }
      if (!stocked.length) throw bad("All received goods from this order are out of stock — import cost cannot be capitalized onto inventory. Record a manual journal entry instead.");
      const totalBase = stocked.reduce((s, b) => s + b.base, 0);
      if (!(totalBase > 0)) throw bad("Received goods in stock have zero value — cannot allocate import costs by value");
      // Allocate pro-rata by received value; rounding residual goes to the last product.
      let allocated = 0;
      const allocations: { productId: number; amount: number; perUnit: number }[] = [];
      for (let i = 0; i < stocked.length; i++) {
        const b = stocked[i];
        const share = i === stocked.length - 1 ? r2(amount - allocated) : r2(amount * (b.base / totalBase));
        allocated = r2(allocated + share);
        const perUnit = r2(share / b.qty);
        if (perUnit > 0) await c.query("UPDATE products SET cost_price = cost_price + $1 WHERE id=$2", [perUnit, b.productId]);
        allocations.push({ productId: b.productId, amount: share, perUnit });
      }
      let creditAccount: any = "ap";
      if (ic.accountId) {
        const acc = await q1("SELECT id, subtype FROM accounts WHERE id=$1", [ic.accountId], c);
        if (!acc || !["cash", "bank"].includes(acc.subtype)) throw bad("Paid-from account must be a cash/bank account");
        creditAccount = acc.id;
      }
      await postEntry(c, { date: ic.costDate, description: `Import cost ${ic.number} — ${ic.description}`, sourceType: "import_cost", sourceId: ic.id, userId: user.id,
        lines: [{ account: "inventory", debit: amount }, { account: creditAccount, credit: amount }] });
      await c.query("UPDATE import_costs SET status='posted', allocated_total=$1 WHERE id=$2", [amount, ic.id]);
      return { ok: true, allocated: amount, allocations };
    },
  },
  "period.close": {
    perm: "finance.approve",
    run: async ({ c, user, body }) => {
      let row = body.id ? await q1("SELECT * FROM accounting_periods WHERE id=$1 FOR UPDATE", [int(body.id, "Period")], c) : null;
      if (!row) {
        const startDate = String(body.startDate ?? "");
        const endDate = String(body.endDate ?? startDate);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) throw bad("Valid start and end dates are required");
        const periodKey = String(body.periodKey || startDate.slice(0, 7));
        row = await q1("INSERT INTO accounting_periods (period_key, start_date, end_date, notes) VALUES ($1,$2,$3,$4) ON CONFLICT (period_key) DO UPDATE SET start_date=EXCLUDED.start_date, end_date=EXCLUDED.end_date RETURNING *", [periodKey, startDate, endDate, body.notes || null], c);
      }
      if (row.status === "closed") throw bad(`Period ${row.periodKey} is already closed`);
      await c.query("UPDATE accounting_periods SET status='closed', closed_by=$1, closed_at=now(), notes=COALESCE($2, notes) WHERE id=$3", [user.id, body.notes || null, row.id]);
      await c.query("INSERT INTO notifications (user_id, type, severity, title, title_ar, body, body_ar, link, dedupe_key) SELECT id, 'period_closed', 'info', $2, $3, $4, $5, '/r/accounting_periods', $6 FROM users WHERE is_active AND (role_key IN ('super_admin','owner','finance_manager') OR id=$1) ON CONFLICT (user_id, dedupe_key) DO NOTHING",
        [user.id, `Period ${row.periodKey} closed`, `أُغلقت الفترة ${row.periodKey}`, `Postings into ${row.periodKey} are now blocked`, `أُغلقت الفترة ${row.periodKey} — أُوقفت القيود فيها`, `period-closed:${row.id}`]);
      return { ok: true, periodKey: row.periodKey };
    },
  },
  "period.reopen": {
    perm: "admin.update",
    run: async ({ c, user, body }) => {
      const row = await q1("SELECT * FROM accounting_periods WHERE id=$1 FOR UPDATE", [int(body.id, "Period")], c);
      if (!row) throw new ApiError(404, "Period not found");
      if (row.status !== "closed") throw bad(`Period ${row.periodKey} is not closed`);
      await c.query("UPDATE accounting_periods SET status='open', closed_by=NULL, closed_at=NULL WHERE id=$1", [row.id]);
      return { ok: true, periodKey: row.periodKey };
    },
  },
  "vehicle.addLog": {
    perm: "fleet.create",
    run: async ({ c, user, body }) => {
      const vehicleId = int(body.vehicleId, "Vehicle");
      const v = await q1("SELECT * FROM vehicles WHERE id=$1 FOR UPDATE", [vehicleId], c);
      if (!v) throw new ApiError(404, "Vehicle not found");
      assertCanSeeBranch(user as BranchUser, v.branchId, "strict");
      const type = String(body.type || "fuel");
      if (!["fuel", "trip", "maintenance", "repair", "inspection"].includes(type)) throw bad("Invalid log type");
      const odo = num(body.odometer);
      const log = await q1("INSERT INTO vehicle_logs (vehicle_id, log_date, type, odometer, amount, description, driver_id, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        [vehicleId, body.date || today(), type, odo, r2(num(body.amount)), body.description || null, body.driverId ? int(body.driverId) : user.id, user.id], c);
      if (odo > 0) await c.query("UPDATE vehicles SET odometer = GREATEST(odometer, $1) WHERE id=$2", [odo, vehicleId]);
      return { id: log.id };
    },
  },
  "production.issue": {
    perm: "inventory.update",
    run: async ({ c, user, body }) => {
      const orderId = int(body.orderId, "Production order");
      const o = await q1("SELECT * FROM production_orders WHERE id=$1 FOR UPDATE", [orderId], c);
      if (!o) throw new ApiError(404, "Production order not found");
      assertCanSeeBranch(user as BranchUser, o.branchId, "strict");
      await assertWarehouseAccess(c as any, user as BranchUser, o.warehouseId);
      if (o.status !== "draft") throw bad(`Materials for order ${o.number} were already issued (status: ${o.status})`);
      const planned = num(o.quantity);
      if (!(planned > 0)) throw bad("Planned quantity must be positive");
      const bom = await q("SELECT * FROM product_boms WHERE product_id=$1 ORDER BY id", [o.productId], c);
      if (!bom.length) throw bad("No BOM defined for this finished product — add its components under Inventory > Manufacturing BOMs");
      const serialsByProduct: Record<string, unknown> = body.serialsByProduct ?? {};
      let total = 0;
      for (const b of bom) {
        const qty = r2(num(b.quantity) * planned);
        const serials = (Array.isArray(serialsByProduct[String(b.componentId)]) ? (serialsByProduct[String(b.componentId)] as unknown[]) : [])
          .map((s) => String(s).trim()).filter(Boolean);
        const mv = await issueMaterial(c, { productId: b.componentId, warehouseId: o.warehouseId, qty, refType: "production_order", refId: o.id, userId: user.id, note: `Production ${o.number}`, serials });
        total += qty * mv.unitCost;
      }
      const unitCost = planned > 0 ? r2(total / planned) : 0;
      await c.query("UPDATE production_orders SET status='in_progress', material_cost=$1, unit_cost=$2 WHERE id=$3", [r2(total), unitCost, orderId]);
      return { ok: true, materialCost: r2(total), unitCost };
    },
  },
  "production.receive": {
    perm: "inventory.create",
    run: async ({ c, user, body }) => {
      const orderId = int(body.orderId, "Production order");
      const qty = num(body.qty);
      if (!(qty > 0)) throw bad("Received quantity must be positive");
      const o = await q1("SELECT * FROM production_orders WHERE id=$1 FOR UPDATE", [orderId], c);
      if (!o) throw new ApiError(404, "Production order not found");
      assertCanSeeBranch(user as BranchUser, o.branchId, "strict");
      await assertWarehouseAccess(c as any, user as BranchUser, o.warehouseId);
      if (o.status !== "in_progress") throw bad(`Order is ${o.status} — issue materials before receiving finished goods`);
      const planned = num(o.quantity), produced = num(o.producedQty), unitCost = num(o.unitCost);
      if (produced + qty > planned + 0.0005) throw bad(`Cannot receive ${qty}: only ${r2(planned - produced)} left to produce on ${o.number}`);
      if (!(unitCost > 0)) throw bad("Order unit cost is zero — materials were not costed");
      const prod = await q1("SELECT * FROM products WHERE id=$1", [o.productId], c);
      if (!prod) throw new ApiError(404, "Finished product not found");
      const serials: string[] = String(body.serials ?? "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
      if (prod.trackSerial && serials.length !== qty) throw bad(`${qty} serial number(s) required for the finished product`);
      const mv = await moveStock(c, { productId: o.productId, warehouseId: o.warehouseId, type: "receipt", qty, unitCost, refType: "production_order", refId: o.id, userId: user.id, note: `Production receipt ${o.number}` });
      await receiveSerials(c, o.productId, o.warehouseId, serials, 0, prod.warrantyMonths);
      const amount = r2(qty * unitCost);
      if (amount > 0) await postEntry(c, { description: `Finished goods receipt ${o.number} × ${qty}`, sourceType: "production_receipt", sourceId: mv.id, userId: user.id,
        lines: [{ account: "inventory", debit: amount }, { account: "wip", credit: amount }] });
      const newProduced = r2(produced + qty);
      const done = newProduced >= planned - 0.0005;
      await c.query("UPDATE production_orders SET produced_qty=$1, status=$2 WHERE id=$3", [newProduced, done ? "completed" : "in_progress", orderId]);
      if (done) {
        // Write off any residual WIP balance (rounding) so the order closes at zero.
        const residual = r2(num(o.materialCost) - newProduced * unitCost);
        if (Math.abs(residual) > 0.005) await postEntry(c, { description: `Production ${o.number} WIP close-out`, sourceType: "production_closeout", sourceId: orderId, userId: user.id,
          lines: residual > 0
            ? [{ account: "inventory_adj", debit: residual }, { account: "wip", credit: residual }]
            : [{ account: "wip", debit: -residual }, { account: "inventory_adj", credit: -residual }] });
      }
      return { ok: true, produced: newProduced, completed: done };
    },
  },
  "production.cancel": {
    perm: "inventory.update",
    run: async ({ c, user, body }) => {
      const orderId = int(body.orderId, "Production order");
      const o = await q1("SELECT * FROM production_orders WHERE id=$1 FOR UPDATE", [orderId], c);
      if (!o) throw new ApiError(404, "Production order not found");
      assertCanSeeBranch(user as BranchUser, o.branchId, "strict");
      await assertWarehouseAccess(c as any, user as BranchUser, o.warehouseId);
      if (o.status === "completed" || o.status === "cancelled") throw bad(`Order is already ${o.status}`);
      if (num(o.producedQty) > 0) throw bad("Cannot cancel: finished goods were already received from this order");
      const issues = await q("SELECT * FROM stock_movements WHERE ref_type='production_order' AND ref_id=$1 AND type='issue' ORDER BY id", [orderId], c);
      for (const m of issues) {
        const backQty = Math.abs(num(m.quantity));
        const back = await moveStock(c, { productId: m.productId, warehouseId: m.warehouseId, type: "receipt", qty: backQty, unitCost: num(m.unitCost), refType: "production_cancel", refId: o.id, userId: user.id, note: `Cancel ${o.number} — materials returned` });
        const amount = r2(backQty * num(m.unitCost));
        if (amount > 0) await postEntry(c, { description: `Materials returned (${o.number})`, sourceType: "production_return", sourceId: back.id, userId: user.id,
          lines: [{ account: "inventory", debit: amount }, { account: "wip", credit: amount }] });
      }
      await c.query("UPDATE production_orders SET status='cancelled' WHERE id=$1", [orderId]);
      return { ok: true };
    },
  },
  "stock.move": {
    perm: "inventory.create",
    run: async ({ c, user, body }) => {
      const productId = int(body.productId, "Product"), wh = int(body.warehouseId, "Warehouse");
      const qty = num(body.qty);
      const type = String(body.type);
      const serials: string[] = String(body.serials ?? "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
      const prod = await q1("SELECT * FROM products WHERE id=$1", [productId], c);
      if (!prod) throw new ApiError(404, "Product not found");
      await assertWarehouseAccess(c as any, user as BranchUser, wh);
      const projectId = body.projectId ? int(body.projectId) : null;
      if (type === "receipt") {
        if (!(qty > 0)) throw bad("Quantity must be positive");
        const unitCost = num(body.unitCost) || num(prod.costPrice);
        if (prod.trackSerial && serials.length !== qty) throw bad(`${qty} serial number(s) required`);
        const mv = await moveStock(c, { productId, warehouseId: wh, type: "receipt", qty, unitCost, refType: "manual", userId: user.id, note: body.note });
        await receiveSerials(c, productId, wh, serials, 0, prod.warrantyMonths);
        if (unitCost > 0) await postEntry(c, { description: `Manual stock receipt ${prod.sku} × ${qty}`, sourceType: "stock_receipt", sourceId: mv.id, userId: user.id,
          lines: [{ account: "inventory", debit: r2(qty * unitCost) }, { account: "capital", credit: r2(qty * unitCost) }] });
        return { id: mv.id };
      }
      if (type === "issue") {
        if (!projectId && !body.note) throw bad("Select a project or enter a reason for the issue");
        const mv = await issueMaterial(c, { productId, warehouseId: wh, qty, projectId, refType: projectId ? "project" : "manual", refId: projectId, userId: user.id, note: body.note, serials });
        return { id: mv.id };
      }
      if (type === "return") {
        if (!(qty > 0)) throw bad("Quantity must be positive");
        const mv = await moveStock(c, { productId, warehouseId: wh, type: "return", qty, projectId, refType: "project", refId: projectId, userId: user.id, note: body.note });
        const amount = r2(qty * mv.unitCost);
        if (amount > 0) await postEntry(c, { description: `Material return ${prod.sku} × ${qty}`, sourceType: "stock_return", sourceId: mv.id, userId: user.id,
          lines: [{ account: "inventory", debit: amount, projectId }, { account: projectId ? "cogs" : "inventory_adj", credit: amount, projectId }] });
        if (projectId) await c.query("UPDATE project_bom SET issued_qty = GREATEST(issued_qty - $1, 0) WHERE id = (SELECT id FROM project_bom WHERE project_id=$2 AND product_id=$3 ORDER BY id LIMIT 1)", [qty, projectId, productId]);
        for (const s of serials) await c.query("UPDATE serial_numbers SET status='in_stock', warehouse_id=$1, project_id=NULL, system_id=NULL WHERE product_id=$2 AND serial=$3", [wh, productId, s]);
        return { id: mv.id };
      }
      if (type === "transfer") {
        const to = int(body.toWarehouseId, "Destination warehouse");
        if (to === wh) throw bad("Source and destination must differ");
        await assertWarehouseAccess(c as any, user as BranchUser, to);
        if (!(qty > 0)) throw bad("Quantity must be positive");
        if (prod.trackSerial && serials.length !== qty) throw bad(`${qty} serial number(s) required`);
        const tid = await nextNumber(c, "TRF");
        const out = await moveStock(c, { productId, warehouseId: wh, type: "transfer_out", qty: -qty, transferId: tid, refType: "transfer", userId: user.id, note: body.note });
        await moveStock(c, { productId, warehouseId: to, type: "transfer_in", qty, unitCost: out.unitCost, transferId: tid, refType: "transfer", userId: user.id, note: body.note });
        for (const s of serials) {
          const r = await c.query("UPDATE serial_numbers SET warehouse_id=$1 WHERE product_id=$2 AND serial=$3 AND warehouse_id=$4 AND status='in_stock'", [to, productId, s, wh]);
          if (!r.rowCount) throw bad(`Serial ${s} is not in the source warehouse`);
        }
        return { transfer: tid };
      }
      if (type === "adjustment") {
        if (qty === 0) throw bad("Quantity cannot be zero");
        const mv = await moveStock(c, { productId, warehouseId: wh, type: "adjustment", qty, refType: "adjustment", userId: user.id, note: body.note || "Manual adjustment" });
        const amount = r2(Math.abs(qty) * mv.unitCost);
        if (amount > 0) await postEntry(c, { description: `Stock adjustment ${prod.sku} ${qty}`, sourceType: "stock_adjust", sourceId: mv.id, userId: user.id,
          lines: qty > 0 ? [{ account: "inventory", debit: amount }, { account: "inventory_adj", credit: amount }] : [{ account: "inventory_adj", debit: amount }, { account: "inventory", credit: amount }] });
        return { id: mv.id };
      }
      throw bad("Unknown movement type");
    },
  },
  "count.submit": {
    perm: "inventory.update",
    run: async ({ c, user, body }) => {
      const wh = int(body.warehouseId, "Warehouse");
      const lines: { productId: number; countedQty: number }[] = (body.lines ?? []).filter((l: any) => l.countedQty !== "" && l.countedQty != null);
      if (!lines.length) throw bad("Enter at least one counted quantity");
      const number = await nextNumber(c, "CNT");
      const cnt = await q1("INSERT INTO stock_counts (number, warehouse_id, status, count_date, notes, created_by) VALUES ($1,$2,'completed',$3,$4,$5) RETURNING id", [number, wh, today(), body.notes || null, user.id], c);
      let adjusted = 0;
      for (const l of lines) {
        const sys = await stockOf(c, l.productId, wh);
        const counted = num(l.countedQty);
        if (counted < 0) throw bad("Counted quantity cannot be negative");
        const diff = r2(counted - sys);
        await c.query("INSERT INTO stock_count_lines (count_id, product_id, system_qty, counted_qty, difference) VALUES ($1,$2,$3,$4,$5)", [cnt.id, l.productId, sys, counted, diff]);
        if (Math.abs(diff) > 0.0005) {
          const mv = await moveStock(c, { productId: l.productId, warehouseId: wh, type: "adjustment", qty: diff, refType: "stock_count", refId: cnt.id, userId: user.id, note: `Count ${number}` });
          const amount = r2(Math.abs(diff) * mv.unitCost);
          if (amount > 0) await postEntry(c, { description: `Stock count ${number} adjustment`, sourceType: "stock_adjust", sourceId: mv.id, userId: user.id,
            lines: diff > 0 ? [{ account: "inventory", debit: amount }, { account: "inventory_adj", credit: amount }] : [{ account: "inventory_adj", debit: amount }, { account: "inventory", credit: amount }] });
          adjusted++;
        }
      }
      return { id: cnt.id, adjusted };
    },
  },

  /* ---------- projects ---------- */
  "project.design": {
    perm: "projects.update",
    run: async ({ c, body }) => {
      const p = await q1("SELECT * FROM projects WHERE id=$1 FOR UPDATE", [int(body.projectId, "projectId")], c);
      if (!p) throw new ApiError(404, "Project not found");
      const d = await designCalc(c, p, body.panelProductId ? int(body.panelProductId) : undefined);
      let missing: string[] = [];
      if (body.apply) {
        await c.query("UPDATE projects SET capacity_kw=$1, daily_consumption_kwh=$2 WHERE id=$3", [d.actualKw, d.dailyKwh, p.id]);
        if (body.generateBom) missing = await generateBom(c, p, d);
      }
      return { design: d, missing };
    },
  },
  "project.createQuote": {
    perm: "sales.create",
    run: async ({ c, user, body }) => {
      const p = await q1("SELECT * FROM projects WHERE id=$1", [int(body.projectId)], c);
      if (!p) throw new ApiError(404, "Project not found");
      const bom = await q("SELECT b.*, pr.name, pr.sku FROM project_bom b JOIN products pr ON pr.id=b.product_id WHERE b.project_id=$1 ORDER BY b.id", [p.id], c);
      if (!bom.length) throw bad("Project has no bill of materials");
      const markup = num(body.markupPct);
      const number = await nextNumber(c, "QT");
      const qt = await q1(
        "INSERT INTO quotes (number, customer_id, project_id, status, issue_date, valid_until, tax_rate, sales_rep_id) VALUES ($1,$2,$3,'draft',$4,$5,$6,$7) RETURNING id",
        [number, p.customerId, p.id, today(), addDays(today(), 30), num(await getSetting("tax_rate", 0)), user.id], c);
      await insertLines(c, "sales", "quote", qt.id, bom.map((b: any) => ({
        productId: b.productId, description: `${b.name} (${b.sku})`, quantity: b.quantity,
        unitPrice: r2((num(b.unitPrice) || num(b.unitCost)) * (1 + markup / 100)),
      })));
      await recalcSales(c, "quote", qt.id);
      return { id: qt.id };
    },
  },
  "project.createPurchaseRequest": {
    perm: "procurement.create",
    run: async ({ c, user, body }) => {
      const p = await q1("SELECT * FROM projects WHERE id=$1", [int(body.projectId)], c);
      if (!p) throw new ApiError(404, "Project not found");
      const need = await q(
        `SELECT b.product_id, pr.name, pr.sku, b.unit_cost, b.quantity - b.issued_qty - COALESCE((SELECT SUM(quantity) FROM stock_movements m WHERE m.product_id=b.product_id),0) AS shortage
           FROM project_bom b JOIN products pr ON pr.id=b.product_id WHERE b.project_id=$1`, [p.id], c);
      const short = need.filter((n: any) => num(n.shortage) > 0.0005);
      if (!short.length) throw bad("All BOM items are covered by issued material or current stock");
      const number = await nextNumber(c, "PR");
      const pr = await q1("INSERT INTO purchase_requests (number, project_id, requested_by, notes) VALUES ($1,$2,$3,$4) RETURNING id", [number, p.id, user.id, `Shortage for project ${p.code}`], c);
      await insertLines(c, "purchase", "request", pr.id, short.map((s: any) => ({ productId: s.productId, description: `${s.name} (${s.sku})`, quantity: num(s.shortage), unitPrice: num(s.unitCost) })));
      await recalcPurchase(c, "request", pr.id);
      return { id: pr.id };
    },
  },

  /* ---------- field ---------- */
  "visit.toggle": {
    perm: "field.update",
    run: async ({ c, body }) => {
      const v = await q1("SELECT checklist FROM field_visits WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!v) throw new ApiError(404, "Not found");
      const list = v.checklist as { label: string; done: boolean }[];
      const i = int(body.index, "index");
      if (!list[i]) throw bad("Invalid item");
      list[i].done = !!body.done;
      await c.query("UPDATE field_visits SET checklist=$1 WHERE id=$2", [JSON.stringify(list), int(body.id)]);
      return { ok: true };
    },
  },
  "visit.start": {
    perm: "field.update",
    run: async ({ c, body }) => {
      await c.query("UPDATE field_visits SET status='in_progress', started_at=COALESCE(started_at, now()) WHERE id=$1 AND status='scheduled'", [int(body.id)]);
      return { ok: true };
    },
  },
  "visit.complete": {
    perm: "field.update",
    run: async ({ c, body }) => {
      const v = await q1("SELECT * FROM field_visits WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!v) throw new ApiError(404, "Not found");
      const pending = (v.checklist as any[]).filter((x) => !x.done).length;
      if (pending && !body.force) throw bad(`${pending} checklist item(s) are not completed`, "checklist_incomplete");
      await c.query("UPDATE field_visits SET status='completed', completed_at=now(), report=COALESCE($1, report), hours_worked=$2 WHERE id=$3", [body.report || null, num(body.hoursWorked), v.id]);
      if (v.maintenanceRequestId) await c.query("UPDATE maintenance_requests SET status='in_progress' WHERE id=$1 AND status IN ('open','assigned')", [v.maintenanceRequestId]);
      return { ok: true };
    },
  },
  "visit.material": {
    perm: "field.update",
    run: async ({ c, user, body }) => {
      const v = await q1("SELECT * FROM field_visits WHERE id=$1", [int(body.id)], c);
      if (!v) throw new ApiError(404, "Not found");
      const serials = String(body.serials ?? "").split(/[\n,;]+/).map((s: string) => s.trim()).filter(Boolean);
      const mr = v.maintenanceRequestId ? await q1("SELECT system_id, customer_id FROM maintenance_requests WHERE id=$1", [v.maintenanceRequestId], c) : null;
      const mv = await issueMaterial(c, { productId: int(body.productId, "Product"), warehouseId: int(body.warehouseId, "Warehouse"), qty: num(body.qty), projectId: v.projectId,
        refType: "field_visit", refId: v.id, userId: user.id, note: `Visit ${v.number}`, serials, customerId: v.customerId ?? mr?.customerId, systemId: mr?.systemId });
      return { id: mv.id };
    },
  },
  "maintenance.part": {
    perm: "maintenance.update",
    run: async ({ c, user, body }) => {
      const m = await q1("SELECT * FROM maintenance_requests WHERE id=$1", [int(body.id)], c);
      if (!m) throw new ApiError(404, "Not found");
      const serials = String(body.serials ?? "").split(/[\n,;]+/).map((s: string) => s.trim()).filter(Boolean);
      const mv = await issueMaterial(c, { productId: int(body.productId, "Product"), warehouseId: int(body.warehouseId, "Warehouse"), qty: num(body.qty), refType: "maintenance_request", refId: m.id,
        userId: user.id, note: `Maintenance ${m.number}`, serials, customerId: m.customerId, systemId: m.systemId });
      return { id: mv.id };
    },
  },
  "maintenance.generate": { perm: "maintenance.create", run: async ({ c }) => ({ created: await generateDueMaintenance(c, 0) }) },
  "automation.run": { perm: null, notx: true, run: async () => runAutomation(true) },

  /* ---------- HR ---------- */
  "attendance.punch": {
    perm: null,
    run: async ({ c, user, body }) => {
      const emp = await q1("SELECT id FROM employees WHERE user_id=$1 AND status <> 'terminated'", [user.id], c);
      if (!emp) throw bad("Your user is not linked to an employee profile. Ask HR to link it.");
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const start = String(await getSetting("work_start", "09:00"));
      const ex = await q1("SELECT * FROM attendance WHERE employee_id=$1 AND work_date=$2", [emp.id, today()], c);
      if (body.mode === "out") {
        if (!ex) throw bad("You have not checked in today");
        await c.query("UPDATE attendance SET check_out=$1 WHERE id=$2", [hhmm, ex.id]);
      } else {
        if (ex?.checkIn) throw bad("Already checked in today");
        await c.query(`INSERT INTO attendance (employee_id, work_date, check_in, status) VALUES ($1,$2,$3,$4)
          ON CONFLICT (employee_id, work_date) DO UPDATE SET check_in=EXCLUDED.check_in, status=EXCLUDED.status`, [emp.id, today(), hhmm, hhmm > start ? "late" : "present"]);
      }
      return { time: hhmm };
    },
  },
  "payroll.generate": {
    perm: "hr.create",
    run: async ({ c, user, body }) => {
      const period = String(body.period ?? "");
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw bad("Period must be YYYY-MM");
      if (await q1("SELECT id FROM payroll_runs WHERE period=$1", [period], c)) throw bad("A payroll run already exists for this period");
      const emps = await q("SELECT * FROM employees WHERE status='active'", [], c);
      if (!emps.length) throw bad("No active employees");
      const run = await q1("INSERT INTO payroll_runs (period, created_by) VALUES ($1,$2) RETURNING id", [period, user.id], c);
      let gross = 0, ded = 0, net = 0;
      for (const e of emps) {
        const comm = e.userId ? num((await q1("SELECT COALESCE(SUM(amount),0) AS s FROM commissions WHERE user_id=$1 AND status='approved'", [e.userId], c)).s) : 0;
        const bonus = num((await q1("SELECT COALESCE(SUM(amount),0) AS s FROM employee_adjustments WHERE employee_id=$1 AND period=$2 AND status='pending' AND type='bonus'", [e.id, period], c)).s);
        const dd = num((await q1("SELECT COALESCE(SUM(amount),0) AS s FROM employee_adjustments WHERE employee_id=$1 AND period=$2 AND status='pending' AND type IN ('deduction','advance')", [e.id, period], c)).s);
        const abs = (await q1("SELECT COUNT(*)::int AS n FROM attendance WHERE employee_id=$1 AND status='absent' AND to_char(work_date,'YYYY-MM')=$2", [e.id, period], c)).n;
        const unpaid = (await q1(`SELECT COALESCE(SUM(days),0)::int AS n FROM leave_requests WHERE employee_id=$1 AND status='approved' AND type='unpaid' AND to_char(start_date,'YYYY-MM')=$2`, [e.id, period], c)).n;
        const absDed = r2(((abs + unpaid) * num(e.baseSalary)) / 30);
        const g = r2(num(e.baseSalary) + num(e.allowances) + comm + bonus);
        const nt = r2(g - dd - absDed);
        await c.query("INSERT INTO payslips (run_id, employee_id, base_salary, allowances, commissions, bonuses, deductions, absence_deduction, net) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          [run.id, e.id, e.baseSalary, e.allowances, comm, bonus, dd, absDed, nt]);
        gross += g; ded += dd + absDed; net += nt;
      }
      await c.query("UPDATE payroll_runs SET total_gross=$1, total_deductions=$2, total_net=$3 WHERE id=$4", [r2(gross), r2(ded), r2(net), run.id]);
      return { id: run.id };
    },
  },
  "payroll.discard": {
    perm: "hr.delete",
    run: async ({ c, body }) => {
      const r = await q1("SELECT status FROM payroll_runs WHERE id=$1", [int(body.id)], c);
      if (!r || r.status !== "draft") throw bad("Only draft payroll runs can be discarded");
      await c.query("DELETE FROM payroll_runs WHERE id=$1", [int(body.id)]);
      return { ok: true };
    },
  },
  "payroll.pay": {
    perm: "hr.approve",
    run: async ({ c, user, body }) => {
      const run = await q1("SELECT * FROM payroll_runs WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!run || run.status !== "approved") throw bad("Payroll must be approved before payment");
      const acc = await q1("SELECT id, subtype FROM accounts WHERE id=$1", [int(body.accountId, "Account")], c);
      if (!acc || !["cash", "bank"].includes(acc.subtype)) throw bad("Select a cash or bank account");
      const s = await q1("SELECT COALESCE(SUM(commissions),0) AS comm FROM payslips WHERE run_id=$1", [run.id], c);
      const comm = num(s.comm);
      const je = await postEntry(c, { description: `Payroll ${run.period}`, sourceType: "payroll", sourceId: run.id, userId: user.id,
        lines: [
          { account: "salaries_exp", debit: r2(num(run.totalGross) - comm - num(run.totalDeductions)) },
          { account: "commission_exp", debit: comm },
          { account: acc.id, credit: num(run.totalNet) },
        ] });
      await c.query("UPDATE payroll_runs SET status='paid', journal_entry_id=$1, paid_at=now() WHERE id=$2", [je, run.id]);
      await c.query("UPDATE employee_adjustments SET status='applied' WHERE period=$1 AND status='pending'", [run.period]);
      await c.query(`UPDATE commissions SET status='paid' WHERE status='approved' AND user_id IN (SELECT e.user_id FROM payslips p JOIN employees e ON e.id=p.employee_id WHERE p.run_id=$1 AND p.commissions>0)`, [run.id]);
      return { ok: true };
    },
  },

  /* ---------- finance ---------- */
  "journal.create": {
    perm: "finance.create",
    run: async ({ c, user, body }) => {
      const lines = (body.lines ?? []).map((l: any) => ({ account: int(l.accountId, "Account"), debit: num(l.debit), credit: num(l.credit), description: l.description, projectId: l.projectId || null, costCenterId: l.costCenterId || null }));
      if (!String(body.description ?? "").trim()) throw bad("Description is required");
      const id = await postEntry(c, { date: body.date || today(), description: String(body.description).trim(), lines, userId: user.id });
      return { id };
    },
  },
  "journal.void": {
    perm: "finance.approve",
    run: async ({ c, user, body }) => {
      const e = await q1("SELECT * FROM journal_entries WHERE id=$1 FOR UPDATE", [int(body.id)], c);
      if (!e || e.status !== "posted") throw bad("Entry cannot be voided");
      if (e.sourceType) throw bad("System-generated entries must be reversed from their source document");
      const lines = await q("SELECT * FROM journal_lines WHERE entry_id=$1", [e.id], c);
      const rid = await postEntry(c, { description: `Reversal of ${e.number}`, sourceType: "reversal", sourceId: e.id, userId: user.id,
        lines: lines.map((l: any) => ({ account: l.accountId, debit: num(l.credit), credit: num(l.debit), projectId: l.projectId, costCenterId: l.costCenterId })) });
      await c.query("UPDATE journal_entries SET status='void' WHERE id=$1", [e.id]);
      await c.query("UPDATE journal_entries SET reversal_of=$1 WHERE id=$2", [e.id, rid]);
      return { id: rid };
    },
  },
  "recon.toggle": {
    perm: "finance.update",
    run: async ({ c, body }) => {
      const ids = (body.lineIds ?? []).map((x: any) => int(x));
      await c.query("UPDATE journal_lines SET reconciled=$1, reconciled_at=CASE WHEN $1 THEN now() ELSE NULL END WHERE id = ANY($2)", [!!body.reconciled, ids]);
      return { ok: true };
    },
  },
  ...ADMIN_ACTIONS,
};

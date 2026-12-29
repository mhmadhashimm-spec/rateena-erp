// Remove the six-month demo dataset created by seed-demo6m.mjs — and ONLY that
// dataset (rows carry [DEMO6M] / DM6- / @demo6m.test markers; anything created
// by hand stays untouched). Also resets doc-number sequences to the surviving max.
// Run:  node scripts/purge-demo6m.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Client } = require("pg");
const env = Object.fromEntries(fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8")
  .split("\n").filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const c = new Client({ connectionString: process.env.DATABASE_URL || env.DATABASE_URL });
await c.connect();
const MARK = "%[DEMO6M]%";
const del = async (sql, params = []) => { const r = await c.query(sql, params); return r.rowCount; };

await c.query("BEGIN");
try {
  const q = async (sql, params = []) => (await c.query(sql, params)).rows.map((r) => r.id);
  const inv = await q(`SELECT id FROM invoices WHERE notes LIKE '${MARK}'`);
  const so = await q(`SELECT id FROM sales_orders WHERE notes LIKE '${MARK}'`);
  const pf = await q(`SELECT id FROM proforma_invoices WHERE notes LIKE '${MARK}'`);
  const qt = await q(`SELECT id FROM quotes WHERE notes LIKE '${MARK}'`);
  const po = await q(`SELECT id FROM purchase_orders WHERE notes LIKE '${MARK}'`);
  const exp = await q(`SELECT id FROM expenses WHERE description LIKE '${MARK}'`);
  const sinv = await q(`SELECT id FROM supplier_invoices WHERE notes LIKE '${MARK}' OR order_id = ANY($1)`, [po]);
  const proj = await q(`SELECT id FROM projects WHERE description LIKE '${MARK}'`);
  const prod = await q(`SELECT id FROM products WHERE sku LIKE 'DM6-%'`);
  const cus = await q(`SELECT id FROM customers WHERE email LIKE '%@demo6m.test'`);
  const sup = await q(`SELECT id FROM suppliers WHERE notes LIKE '${MARK}' OR email LIKE '%@demo6m.test'`);
  const emp = await q(`SELECT id FROM employees WHERE email LIKE '%@demo6m.test'`);
  const usr = await q(`SELECT id FROM users WHERE email LIKE '%@demo6m.test'`);
  const pay = await q(`SELECT id FROM payments WHERE notes LIKE '${MARK}' OR invoice_id = ANY($1) OR supplier_invoice_id = ANY($2)`, [inv, sinv]);
  const grn = await q(`SELECT id FROM goods_receipts WHERE order_id = ANY($1)`, [po]);
  const je = await q(`SELECT id FROM journal_entries WHERE description LIKE '${MARK}'
     OR (source_type='invoice' AND source_id = ANY($1))
     OR (source_type='payment' AND source_id = ANY($2))
     OR (source_type='expense' AND source_id = ANY($3))
     OR (source_type='supplier_invoice' AND source_id = ANY($4))`, [inv, pay, exp, sinv]);
  // also journals referenced directly by demo rows
  const je2 = await q(`SELECT journal_entry_id AS id FROM invoices WHERE id = ANY($1) AND journal_entry_id IS NOT NULL
     UNION SELECT journal_entry_id FROM payments WHERE id = ANY($1)
     UNION SELECT journal_entry_id FROM expenses WHERE id = ANY($2)
     UNION SELECT journal_entry_id FROM supplier_invoices WHERE id = ANY($3)`, [inv.concat(pay), exp, sinv]);
  const allJe = [...new Set([...je, ...je2])];

  const counts = {};
  counts.approval_requests = await del(`DELETE FROM approval_requests WHERE (entity_type='expense' AND entity_id = ANY($1)) OR (entity_type='purchase_order' AND entity_id = ANY($2)) OR (entity_type='quote' AND entity_id = ANY($3))`, [exp, po, qt]);
  counts.notifications = await del(`DELETE FROM notifications WHERE user_id = ANY($1)`, [usr]);
  counts.commissions = await del(`DELETE FROM commissions WHERE invoice_id = ANY($1)`, [inv]);
  counts.journal_lines = await del(`DELETE FROM journal_lines WHERE entry_id = ANY($1)`, [allJe]);
  counts.journal_entries = await del(`DELETE FROM journal_entries WHERE id = ANY($1)`, [allJe]);
  counts.payments = await del(`DELETE FROM payments WHERE id = ANY($1)`, [pay]);
  counts.sales_lines = await del(`DELETE FROM sales_lines WHERE (doc_type='invoice' AND doc_id = ANY($1)) OR (doc_type='order' AND doc_id = ANY($2)) OR (doc_type='proforma' AND doc_id = ANY($3)) OR (doc_type='quote' AND doc_id = ANY($4))`, [inv, so, pf, qt]);
  counts.purchase_lines = await del(`DELETE FROM purchase_lines WHERE doc_type='order' AND doc_id = ANY($1)`, [po]);
  counts.serial_numbers = await del(`DELETE FROM serial_numbers WHERE product_id = ANY($1) OR receipt_id = ANY($2)`, [prod, grn]);
  counts.stock_movements = await del(`DELETE FROM stock_movements WHERE product_id = ANY($1) OR (ref_type='grn' AND ref_id = ANY($2))`, [prod, grn]);
  counts.goods_receipts = await del(`DELETE FROM goods_receipts WHERE id = ANY($1)`, [grn]);
  counts.supplier_invoices = await del(`DELETE FROM supplier_invoices WHERE id = ANY($1)`, [sinv]);
  counts.invoices = await del(`DELETE FROM invoices WHERE id = ANY($1)`, [inv]);
  counts.proformas = await del(`DELETE FROM proforma_invoices WHERE id = ANY($1)`, [pf]);
  counts.quotes = await del(`DELETE FROM quotes WHERE id = ANY($1)`, [qt]);
  counts.sales_orders = await del(`DELETE FROM sales_orders WHERE id = ANY($1)`, [so]);
  counts.purchase_orders = await del(`DELETE FROM purchase_orders WHERE id = ANY($1)`, [po]);
  counts.expenses = await del(`DELETE FROM expenses WHERE id = ANY($1)`, [exp]);
  counts.projects = await del(`DELETE FROM projects WHERE id = ANY($1)`, [proj]);
  counts.employees = await del(`DELETE FROM employees WHERE id = ANY($1)`, [emp]);
  counts.departments = await del(`DELETE FROM departments WHERE description LIKE '${MARK}'`);
  counts.customers = await del(`DELETE FROM customers WHERE id = ANY($1)`, [cus]);
  counts.suppliers = await del(`DELETE FROM suppliers WHERE id = ANY($1)`, [sup]);
  counts.products = await del(`DELETE FROM products WHERE id = ANY($1)`, [prod]);
  counts.sessions = await del(`DELETE FROM sessions WHERE user_id = ANY($1)`, [usr]);
  counts.audit_logs = await del(`DELETE FROM audit_logs WHERE user_id = ANY($1)`, [usr]);
  counts.users = await del(`DELETE FROM users WHERE id = ANY($1)`, [usr]);

  // Reset number sequences to the max suffix still present per prefix/year.
  const year = new Date().getFullYear();
  const seqMap = [
    ["INV", "invoices", "number"], ["SO", "sales_orders", "number"], ["PF", "proforma_invoices", "number"],
    ["QT", "quotes", "number"], ["PO", "purchase_orders", "number"], ["GRN", "goods_receipts", "number"],
    ["PAY", "payments", "number"], ["EXP", "expenses", "number"], ["SINV", "supplier_invoices", "number"],
    ["JE", "journal_entries", "number"], ["CUS", "customers", "code"], ["SUP", "suppliers", "code"],
    ["EMP", "employees", "code"], ["PRJ", "projects", "code"],
  ];
  for (const [prefix, table, col] of seqMap) {
    const r = await c.query(`SELECT COALESCE(MAX((regexp_match(${col}, '-(\\d+)$'))[1]::int),0) AS m FROM ${table} WHERE ${col} LIKE $1`, [`${prefix}-${year}-%`]);
    await c.query(`INSERT INTO sequences (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2`, [`${prefix}-${year}`, r.rows[0].m]);
  }
  await c.query("COMMIT");
  console.log("PURGED", counts);
} catch (e) {
  await c.query("ROLLBACK");
  console.error("PURGE FAILED (rolled back):", e.message);
  process.exit(1);
}
await c.end();

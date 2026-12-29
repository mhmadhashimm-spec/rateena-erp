// Demo seed: six months of realistic trading (Jul–Dec 2026) created through the
// app's own APIs (so journal entries, stock moves, commissions and numbering are
// exactly what the system produces live). Every demo row carries a marker so it
// can be removed cleanly later with purge-demo6m.mjs:
//   products  sku LIKE 'DM6-%'
//   docs      notes/description LIKE '%[DEMO6M]%', payments notes likewise
//   parties   email LIKE '%@demo6m.test' (suppliers also notes marker)
//   users     email LIKE '%@demo6m.test'
// Run:  node scripts/seed-demo6m.mjs        (server must be running on :3000)
import fs from "node:fs";
import crypto from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Client } = require("pg");

const BASE = process.env.SEED_BASE || "http://localhost:3000";
const MARK = "[DEMO6M]";
const env = Object.fromEntries(fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8")
  .split("\n").filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const pg = new Client({ connectionString: process.env.SEED_DATABASE_URL || env.DATABASE_URL });
await pg.connect();

const r2 = (n) => Math.round(n * 100) / 100;
const D = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const addDays = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let _seed = 42;
const rnd = () => { _seed |= 0; _seed = (_seed + 0x6D2B79F5) | 0; let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

/* ---------- http helpers ---------- */
let cookie = "";
async function req(method, path, body) {
  const r = await fetch(BASE + path, { method, redirect: "manual", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; }
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}: ${JSON.stringify(j).slice(0, 500)}`);
  return j;
}
const act = (name, body) => req("POST", "/api/actions/" + name, body);
const create = async (res, body) => { const r = await req("POST", "/api/r/" + res, body); return r.row ?? r; };
const getLines = async (kind, docType, docId) => (await req("GET", `/api/doc-lines?kind=${kind}&docType=${docType}&docId=${docId}`)).rows ?? [];
async function approveFlow(entityType, id) {
  let r = await act("approval.submit", { entityType, id });
  const requestId = r.requestId;
  let guard = 0;
  while (r.status === "pending" && requestId && guard++ < 6) {
    r = await act("approval.decide", { requestId, approve: true });
    if (r.status !== "pending") break;
  }
  return r;
}

/* ---------- temp actor + demo users ---------- */
async function ensureUser(email, name, password, roleKey, branchId, pct = 0) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = `scrypt$${salt}$${crypto.scryptSync(password, salt, 64).toString("hex")}`;
  const ex = await pg.query("SELECT id FROM users WHERE email=$1", [email]);
  if (ex.rows.length) return ex.rows[0].id;
  const r = await pg.query("INSERT INTO users (email,name,password_hash,role_key,branch_id,price_increase_pct,is_active,preferences) VALUES ($1,$2,$3,$4,$5,$6,true,'{}') RETURNING id",
    [email, name, hash, roleKey, branchId, pct]);
  return r.rows[0].id;
}
const exists = (await pg.query("SELECT 1 FROM products WHERE sku LIKE 'DM6-%' LIMIT 1")).rows.length;
if (exists) { console.error("Demo data already present — run purge-demo6m.mjs first."); await pg.end(); process.exit(1); }

const actorId = await ensureUser("qa-seed@demo6m.test", "QA Seed", "Seed@12345", "super_admin", null);
const shendiUser = await ensureUser("shendi.demo@demo6m.test", "عمر حسن (فرع شندي)", "Demo@123", "sales_rep", 2, 10);
const omdurmanUser = await ensureUser("omdurman.demo@demo6m.test", "محمد إبراهيم (فرع أم درمان)", "Demo@123", "branch_manager", 5, 15);
const salesUser = await ensureUser("sales.demo@demo6m.test", "منى عبد القادر (المبيعات)", "Demo@123", "sales_rep", null, 15);

await req("POST", "/api/auth/login", { email: "qa-seed@demo6m.test", password: "Seed@12345" });
console.log("logged in; seed actor id =", actorId);

/* ---------- reference data ---------- */
const depts = {};
for (const n of ["المبيعات والتسويق", "التركيب والتشغيل", "الإدارة والمالية"]) {
  const ex = await pg.query("SELECT id FROM departments WHERE name=$1", [n]);
  depts[n] = ex.rows.length ? ex.rows[0].id : (await create("departments", { name: n, description: `${MARK} قسم تجريبي` })).id;
}
const employees = [];
const empDefs = [
  ["عمر الفاروق النور", "المبيعات والتسويق", 900000], ["منى عبد القادر", "المبيعات والتسويق", 650000],
  ["ياسر الطيب حسن", "التركيب والتشغيل", 800000], ["عليّة محمود", "التركيب والتشغيل", 550000],
  ["طارق إدريس", "التركيب والتشغيل", 600000], ["حسن عبد الرحيم", "الإدارة والمالية", 750000],
  ["ريم سامي", "الإدارة والمالية", 500000],
];
for (let i = 0; i < empDefs.length; i++) {
  const [name, dept, salary] = empDefs[i];
  employees.push(await create("employees", {
    name, departmentId: depts[dept], phone: `0912${String(300000 + i * 137).slice(0, 6)}`,
    email: `emp${i + 1}@demo6m.test`, hireDate: D(2024 + Math.floor(i / 3), 3 + i, 5),
    status: "active", employmentType: "full_time", baseSalary: salary, allowances: Math.round(salary * 0.2),
    address: "الخرطوم", notes: MARK,
  }));
}
console.log("employees:", employees.length);

const productDefs = [
  // sku, name, category, brand, cur, sale, cost, reorder, serial, warranty
  ["DM6-PNL-550", "لوح شمسي مونو 550 واط", "panel", "SunTech", "USD", 185, 148, 20, false, 25],
  ["DM6-PNL-450", "لوح شمسي 450 واط", "panel", "JA Solar", "USD", 132, 105, 20, false, 25],
  ["DM6-PNL-700T", "لوح شمسي ثنائي الوجه 700 واط", "panel", "Longi", "AED", 640, 520, 10, false, 25],
  ["DM6-INV-5K", "انفيرتر هجين 5.5 كيلوواط", "inverter", "Growatt", "USD", 620, 485, 5, true, 60],
  ["DM6-INV-3K", "انفيرتر هجين 3.2 كيلوواط", "inverter", "Must", "USD", 385, 298, 5, true, 60],
  ["DM6-INV-10K", "انفيرتر هجين 11 كيلوواط", "inverter", "Growatt", "USD", 990, 770, 3, true, 60],
  ["DM6-BAT-5K", "بطارية ليثيوم 5.12 كيلوواط ساعة", "battery", "Pylontech", "USD", 1450, 1140, 4, true, 120],
  ["DM6-BAT-10K", "بطارية ليثيوم 10.24 كيلوواط ساعة", "battery", "Dyness", "AED", 8800, 6900, 2, true, 120],
  ["DM6-BAT-GEL200", "بطارية جل 200 أمبير", "battery", "Narada", "USD", 430, 335, 6, true, 24],
  ["DM6-MPPT-60", "منظم شحن MPPT‏ 60 أمبير", "controller", "Epever", "USD", 148, 112, 8, false, 24],
  ["DM6-CBL-4", "كابل طاقة شمسية 4 مم2 (بالمتر)", "cable", "KBE", "USD", 1.9, 1.3, 500, false, 0],
  ["DM6-CBL-10", "كابل طاقة شمسية 10 مم2 (بالمتر)", "cable", "KBE", "AED", 15, 10.5, 300, false, 0],
  ["DM6-STR-G", "هيكل تثبيت أرضي لمجموعة لوحين", "structure", "Local", "USD", 88, 62, 30, false, 120],
  ["DM6-STR-R", "هيكل تثبيت أسطح", "structure", "Local", "USD", 124, 90, 20, false, 120],
  ["DM6-PROT", "صندوق قواطع ومانعات صواعق", "protection", "Chint", "USD", 42, 29, 40, false, 12],
  ["DM6-MC4", "موصلات MC4 (زوج)", "accessory", "Amphenol", "USD", 6.5, 4.2, 200, false, 0],
  ["DM6-LMP-100", "كشافات إنارة شمسية (كرتون 20)", "accessory", "SolarLux", "AED", 210, 150, 15, false, 12],
  ["DM6-SVC-INST", "خدمة تركيب وتشغيل نظام شمسي", "service", "Rateena", "SDG", 450000, 120000, 0, false, 0],
];
const P = {}; // sku -> {id, sale, cost, cur, name, serial}
for (const [sku, name, category, brand, cur, sale, cost, reorder, serial, warranty] of productDefs) {
  const row = await create("products", {
    sku, name, category, brand, priceCurrency: cur, salePrice: sale, costPrice: cost,
    reorderLevel: reorder, trackSerial: serial, warrantyMonths: warranty, isActive: true,
    unit: sku.includes("CBL") ? "m" : sku.includes("LMP") ? "box" : "pcs",
    description: `${MARK} صنف تجريبي — ${name}`,
  });
  P[sku] = { id: row.id, sale, cost, cur, name, serial };
}
console.log("products:", Object.keys(P).length);

const suppliers = {};
for (const [key, name, country, terms, email] of [
  ["dubai", "شركة النور للاستيراد والتصدير", "الإمارات", 45, "info@alnoor.demo6m.test"],
  ["china", "Guangzhou SunPower Technology", "الصين", 60, "sales@sunpower.demo6m.test"],
  ["khartoum", "شركة الخرطوم للطاقة الشمسية", "السودان", 15, "info@khartoumsolar.demo6m.test"],
  ["omdurman", "مؤسسة أم درمان الكهربائية", "السودان", 30, "info@omdelec.demo6m.test"],
]) {
  suppliers[key] = (await create("suppliers", {
    name, country, paymentTermsDays: terms, email, contactPerson: "قسم المبيعات",
    phone: "010000000" + Math.floor(100 + rnd() * 800), status: "active", notes: MARK + " مورد تجريبي",
  })).id;
}
console.log("suppliers:", Object.values(suppliers).length);

const customerDefs = [
  // name, type, branchId, creditLimit, creditDays, city
  ["أحمد محمد عبد الله", "individual", 2, 0, 0, "شندي"],
  ["شركة الجزيرة الزراعية", "company", 3, 80000000, 45, "النوراب"],
  ["فاطمة الزهراء عمر", "individual", null, 0, 0, "الخرطوم"],
  ["مصنع النيل للبلاستيك", "company", 5, 60000000, 30, "أم درمان"],
  ["خالد مصطفى حسن", "individual", null, 0, 0, "الجيلي"],
  ["مزرعة الواحة", "company", 3, 40000000, 45, "النوراب"],
  ["سارة عبد الرحمن", "individual", 2, 0, 0, "شندي"],
  ["شركة الأفق للإنشاءات", "company", null, 100000000, 30, "الخرطوم"],
  ["محمد الأمين إبراهيم", "individual", null, 0, 0, "أم درمان"],
  ["ورشة الأمل للتجارة", "company", 5, 0, 0, "أم درمان"],
  ["هبة الله يوسف", "individual", null, 0, 0, "بورتسودان"],
  ["مشروع الري الحديث", "institution", null, 70000000, 60, "ود مدني"],
];
const customers = [];
for (let i = 0; i < customerDefs.length; i++) {
  const [name, type, branchId, creditLimit, creditDays, city] = customerDefs[i];
  customers.push(await create("customers", {
    name, type, branchId, creditLimit, creditDays, city, country: "السودان",
    phone: `0912${String(400000 + i * 271).slice(0, 6)}`, email: `customer${i + 1}@demo6m.test`,
    address: `${city} — حي تجريبي ${i + 1}`, source: i % 3 === 0 ? "referral" : "walk_in",
  }));
}
const custByBranch = { null: [], 2: [], 5: [] };
for (const c of customers) (custByBranch[c.branchId ?? "null"] ?? custByBranch.null).push(c);
const walkins = (await pg.query("SELECT id, branch_id FROM customers WHERE code LIKE 'WALKIN%' ORDER BY id")).rows;
const walkinFor = (b) => walkins.find((w) => w.branchId === b) || walkins.find((w) => w.branchId == null) || walkins[0];
console.log("customers:", customers.length, "walkins:", walkins.length);

/* ---------- projects ---------- */
const projects = [];
for (const [name, custIdx, type, systemType, status, kw, value, start, end, progress] of [
  ["نظام ري مزرعة الواحة", 5, "agricultural", "off_grid", "delivered", 45, 78500000, "2026-08-10", "2026-10-05", 100],
  ["نظام طاقة سطح مصنع النيل", 3, "industrial", "on_grid", "installation", 120, 165000000, "2026-09-01", "2026-11-30", 55],
  ["نظام منزلي هجين — أحمد عبد الله", 0, "residential", "hybrid", "delivered", 12.5, 21400000, "2026-07-15", "2026-08-20", 100],
  ["محطة ضخ مشروع الري الحديث", 11, "agricultural", "off_grid", "delivered", 30, 54000000, "2026-10-05", "2026-12-10", 100],
]) {
  projects.push(await create("projects", {
    name, customerId: customers[custIdx].id, type, systemType, status, city: customers[custIdx].city,
    capacityKw: kw, contractValue: value, estimatedCost: Math.round(value * 0.62),
    startDate: start, endDate: end, progress, managerId: salesUser, engineerId: shendiUser,
    peakSunHours: 5.5, systemEfficiency: 0.78, description: `${MARK} مشروع تجريبي`,
  }));
}
console.log("projects:", projects.length);

/* ---------- opening capital ---------- */
await act("journal.create", {
  date: "2026-07-01", description: `${MARK} رأس المال الافتتاحي للتشغيل التجريبي`,
  lines: [{ accountId: 2, debit: 120000000 }, { accountId: 12, credit: 120000000 }],
});

/* ---------- monthly trading ---------- */
const USD = { 7: 2600, 8: 2700, 9: 2800, 10: 2850, 11: 2950, 12: 3000 };
const AED = { 7: 780, 8: 810, 9: 840, 10: 855, 11: 885, 12: 900 };
const rate = (cur, m) => (cur === "SDG" ? 1 : cur === "USD" ? USD[m] : AED[m]);
const serialCounter = {};
const nextSerials = (sku, n) => Array.from({ length: n }, () => `${sku}-${String((serialCounter[sku] = (serialCounter[sku] || 0) + 1)).padStart(4, "0")}`);
const desc = (sku) => `${P[sku].name} (${sku})`;
const priceOf = (sku, m, kind = "sale") => r2(P[sku][kind] * rate(P[sku].cur, m));

function bundle(kind, m, i) {
  const L = (sku, qty, disc = 0) => ({ productId: P[sku].id, description: desc(sku), quantity: qty, unitPrice: priceOf(sku, m), discountPct: disc });
  if (kind === "home") return [L("DM6-PNL-550", 8), L("DM6-INV-5K", 1), L("DM6-BAT-5K", 1), L("DM6-CBL-4", 25), L("DM6-STR-G", 4), L("DM6-PROT", 1), L("DM6-MC4", 4), L("DM6-SVC-INST", 1)];
  if (kind === "farm") return [L("DM6-PNL-700T", 32), L("DM6-INV-10K", 2), L("DM6-BAT-10K", 1), L("DM6-CBL-10", 120), L("DM6-STR-G", 16), L("DM6-PROT", 2), L("DM6-SVC-INST", 1)];
  return [L("DM6-PNL-450", 6, 3), L("DM6-INV-3K", 1), L("DM6-BAT-GEL200", 2), L("DM6-CBL-4", 15), L("DM6-STR-R", 3), L("DM6-MC4", 3), L("DM6-SVC-INST", 1)];
}
const lineSubtotal = (lines) => r2(lines.reduce((s, l) => s + r2(l.quantity * l.unitPrice * (1 - (l.discountPct || 0) / 100)), 0));

async function receivePO(poId, date) {
  const rows = await getLines("purchase", "order", poId);
  const lines = rows.filter((r) => Number(r.quantity) > 0).map((r) => {
    const sku = Object.keys(P).find((k) => P[k].id === r.productId);
    return { lineId: r.id, qty: Number(r.quantity), serials: sku && P[sku].serial ? nextSerials(sku, Number(r.quantity)) : [] };
  });
  return act("po.receive", { orderId: poId, warehouseId: 1, date, notes: MARK + " استلام بضائع", lines });
}
async function buyFrom(supplierKey, items, m, day, taxPct) {
  const po = await create("purchase_orders", {
    supplierId: suppliers[supplierKey], warehouseId: 1, orderDate: D(2026, m, day),
    expectedDate: addDays(D(2026, m, day), 18), taxRate: 0, notes: `${MARK} أمر شراء تجريبي`,
  });
  const lines = items.map(([sku, qty]) => { const up = priceOf(sku, m, "cost"); return { productId: P[sku].id, description: desc(sku), quantity: qty, unitPrice: up, listPrice: up, discountPct: 0 }; });
  await act("doc.saveLines", { kind: "purchase", docType: "order", docId: po.id, lines, header: { taxRate: 0 } });
  await approveFlow("purchase_order", po.id);
  await receivePO(po.id, addDays(D(2026, m, day), 3));
  const subtotal = lineSubtotal(lines);
  const sinv = await create("supplier_invoices", {
    supplierId: suppliers[supplierKey], orderId: po.id, kind: "goods",
    supplierRef: `EXT-${2026}${m}-${po.id}`, issueDate: addDays(D(2026, m, day), 5),
    subtotal, taxAmount: r2(subtotal * taxPct / 100), notes: `${MARK} فاتورة مورد تجريبية`,
  });
  await act("supplierInvoice.post", { id: sinv.id });
  return { po, sinv, subtotal, taxAmount: r2(subtotal * taxPct / 100) };
}
async function paySupplier(sinvId, amount, date, method = "bank_transfer") {
  if (amount <= 0) return;
  await act("payment.record", { direction: "out", supplierInvoiceId: sinvId, accountId: 3, amount: r2(amount), method, paymentDate: date, notes: `${MARK} سداد مورد تجريبي` });
}
async function sell(customer, branchId, projectId, kind, m, day, taxRate, payPlan) {
  const lines = bundle(kind, m, day);
  const order = await create("sales_orders", {
    customerId: customer.id, branchId, projectId, orderDate: D(2026, m, day),
    deliveryDate: addDays(D(2026, m, day), 10), discountAmount: 0, taxRate, notes: `${MARK} طلب بيع نظام شمسي`,
  });
  await act("doc.saveLines", { kind: "sales", docType: "order", docId: order.id, lines, header: { discountAmount: 0, taxRate } });
  await act("doc.transition", { resource: "sales_orders", id: order.id, to: "confirmed" });
  const issueDate = addDays(D(2026, m, day), 2);
  const inv = await create("invoices", {
    customerId: customer.id, branchId, projectId, issueDate,
    dueDate: addDays(issueDate, customer.creditDays > 0 ? customer.creditDays : 30),
    discountAmount: 0, taxRate, notes: `${MARK} فاتورة نظام شمسي`,
  });
  await act("doc.saveLines", { kind: "sales", docType: "invoice", docId: inv.id, lines, header: { discountAmount: 0, taxRate } });
  await act("invoice.issue", { id: inv.id });
  const total = r2(lineSubtotal(lines) * (1 + taxRate / 100));
  if (payPlan === "full") {
    await act("payment.record", { direction: "in", invoiceId: inv.id, accountId: pick([2, 3]), amount: total, method: pick(["cash", "bank_transfer"]), paymentDate: addDays(issueDate, 7), notes: `${MARK} قبض فاتورة` });
  } else if (payPlan === "partial") {
    await act("payment.record", { direction: "in", invoiceId: inv.id, accountId: 3, amount: r2(total * 0.5), method: "bank_transfer", paymentDate: addDays(issueDate, 10), notes: `${MARK} دفعة أولى` });
    const rest = addDays(issueDate, 40);
    if (rest <= "2026-12-29") await act("payment.record", { direction: "in", invoiceId: inv.id, accountId: 3, amount: r2(total * 0.5), method: "bank_transfer", paymentDate: rest, notes: `${MARK} دفعة ثانية` });
  }
  return { order, inv, total };
}

let counts = { orders: 0, invoices: 0, pos: 0, sinv: 0, expenses: 0 };
const branchCycle = [null, 2, 5, null, 2, 5];
const bundleCycle = ["home", "small", "farm"];
for (let mi = 0; mi < 6; mi++) {
  const m = 7 + mi;
  // Purchases: main import PO every month (Dubai), alternate months a second PO.
  const main = await buyFrom("dubai", [["DM6-PNL-550", 40], ["DM6-INV-5K", 4], ["DM6-BAT-5K", 3], ["DM6-MPPT-60", 3], ["DM6-INV-3K", 2]], m, 3, 17);
  counts.pos++; counts.sinv++;
  await paySupplier(main.sinv.id, (main.subtotal + main.taxAmount) * 0.7, addDays(main.sinv.issueDate, 25));
  if (addDays(main.sinv.issueDate, 50) <= "2026-12-29") await paySupplier(main.sinv.id, (main.subtotal + main.taxAmount) * 0.3, addDays(main.sinv.issueDate, 50));
  if (mi % 2 === 1) {
    const extra = await buyFrom("china", [["DM6-PNL-700T", 16], ["DM6-INV-10K", 2], ["DM6-BAT-10K", 1]], m, 8, 17);
    counts.pos++; counts.sinv++;
    await paySupplier(extra.sinv.id, (extra.subtotal + extra.taxAmount) * 0.6, addDays(extra.sinv.issueDate, 30));
  } else {
    const local = await buyFrom("khartoum", [["DM6-CBL-4", 800], ["DM6-CBL-10", 300], ["DM6-STR-G", 40], ["DM6-STR-R", 25], ["DM6-PROT", 30], ["DM6-MC4", 200], ["DM6-LMP-100", 10]], m, 8, 0);
    counts.pos++; counts.sinv++;
    await paySupplier(local.sinv.id, local.subtotal + local.taxAmount, addDays(local.sinv.issueDate, 15), "cash");
  }

  // Sales: 3 orders across branches + 1 walk-in invoice.
  for (let oi = 0; oi < 3; oi++) {
    const branchId = branchCycle[(mi + oi) % 6];
    const pool = branchId ? (custByBranch[branchId] ?? []) : [...custByBranch.null, ...custByBranch[2], ...custByBranch[5]];
    const customer = pool[(mi * 3 + oi) % pool.length];
    const kind = bundleCycle[(mi + oi) % 3];
    const projectId = (kind === "farm" && mi >= 1) ? projects[1].id : kind === "farm" ? projects[0].id : null;
    const taxRate = mi === 3 && oi === 1 ? 17 : 0;
    const plan = oi === 0 ? "full" : oi === 1 ? "partial" : (mi === 5 ? "partial" : "open");
    await sell(customer, branchId, projectId, kind, m, 5 + oi * 4, taxRate, plan);
    counts.orders++; counts.invoices++;
  }
  // Walk-in cash invoice (paid in full), branch rotates.
  {
    const bId = branchCycle[mi];
    const w = walkinFor(bId);
    const lines = bundle(mi % 2 ? "small" : "home", m, mi);
    const issueDate = D(2026, m, 18);
    const inv = await create("invoices", {
      customerId: w.id, branchId: bId, issueDate, dueDate: addDays(issueDate, 30),
      discountAmount: 0, taxRate: 0, notes: `${MARK} فاتورة بيع نقدي مباشر`,
    });
    await act("doc.saveLines", { kind: "sales", docType: "invoice", docId: inv.id, lines, header: { discountAmount: 0, taxRate: 0 } });
    await act("invoice.issue", { id: inv.id });
    await act("payment.record", { direction: "in", invoiceId: inv.id, accountId: 2, amount: lineSubtotal(lines), method: "cash", paymentDate: addDays(issueDate, 1), notes: `${MARK} قبض نقدي` });
    counts.invoices++;
  }
  // One proforma + one quotation per month.
  {
    const customer = customers[(mi * 2) % customers.length];
    const lines = bundle(bundleCycle[mi], m, mi);
    const pf = await create("proforma_invoices", {
      customerId: customer.id, branchId: null, issueDate: D(2026, m, 14),
      validUntil: addDays(D(2026, m, 14), 14), notes: `${MARK} فاتورة مبدئية تجريبية`,
      terms: "الأسعار تشمل النقل داخل الخرطوم. الصلاحية 14 يومًا من تاريخ الإصدار.",
    });
    await act("doc.saveLines", { kind: "sales", docType: "proforma", docId: pf.id, lines, header: { discountAmount: 0, taxRate: 0 } });
    await act("proforma.issue", { id: pf.id });
  }
  {
    const customer = customers[(mi * 3 + 1) % customers.length];
    const lines = bundle(bundleCycle[(mi + 1) % 3], m, mi);
    const q = await create("quotes", {
      customerId: customer.id, branchId: branchCycle[mi], issueDate: D(2026, m, 16),
      validUntil: addDays(D(2026, m, 16), 21), notes: `${MARK} عرض سعر تجريبي`,
      terms: "الدفع 50% مقدمًا والباقي عند التسليم. الضمان حسب بنود العقد.",
    });
    await act("doc.saveLines", { kind: "sales", docType: "quote", docId: q.id, lines, header: { discountAmount: 0, taxRate: 0 } });
    await approveFlow("quote", q.id);
    await act("doc.transition", { resource: "quotes", id: q.id, to: "sent" });
    if (mi % 2) await act("doc.transition", { resource: "quotes", id: q.id, to: "accepted" });
  }
  // Monthly expenses.
  const expDefs = [
    [21, `${MARK} رواتب الشهر`, r2(3900000 * (1 + mi * 0.02)), D(2026, m, 28), 2],
    [23, `${MARK} إيجار المقر والمخزن`, 900000, D(2026, m, 2), 3],
    [25, `${MARK} وقود ونقل`, r2(420000 * (1 + mi * 0.03)), D(2026, m, 18), 2],
    [24, `${MARK} مرافق واتصالات`, 185000, D(2026, m, 20), 3],
    [26, `${MARK} تسويق وإعلان`, 260000, D(2026, m, 12), 2],
  ];
  for (const [accountId, description, amount, expenseDate, paidFrom] of expDefs) {
    const e = await create("expenses", { expenseDate, accountId, description, amount, taxAmount: 0, paidFromAccountId: paidFrom });
    await approveFlow("expense", e.id);
    counts.expenses++;
  }
  console.log(`month ${m} done`);
}

/* Assign demo sales reps (docs were created by the seed actor): Shendi/Omdurman docs to their branch users, the rest to the HQ sales user. */
const likeMark = "%" + MARK + "%";
await pg.query(`UPDATE invoices SET sales_rep_id=$1 WHERE notes LIKE $2 AND branch_id IS NULL`, [salesUser, likeMark]);
await pg.query(`UPDATE invoices SET sales_rep_id=$1 WHERE notes LIKE $2 AND branch_id=2`, [shendiUser, likeMark]);
await pg.query(`UPDATE invoices SET sales_rep_id=$1 WHERE notes LIKE $2 AND branch_id=5`, [omdurmanUser, likeMark]);
await pg.query(`UPDATE sales_orders SET sales_rep_id=$1 WHERE notes LIKE $2 AND (branch_id IS NULL OR branch_id NOT IN (2,5))`, [salesUser, likeMark]);
await pg.query(`UPDATE sales_orders SET sales_rep_id=$1 WHERE notes LIKE $2 AND branch_id=2`, [shendiUser, likeMark]);
await pg.query(`UPDATE sales_orders SET sales_rep_id=$1 WHERE notes LIKE $2 AND branch_id=5`, [omdurmanUser, likeMark]);
await pg.query(`UPDATE commissions c SET user_id=i.sales_rep_id FROM invoices i WHERE c.invoice_id=i.id AND i.notes LIKE $1`, [likeMark]);

/* po.receive averages each receipt cost into products.cost_price (document-currency
   amounts), which would inflate the foreign-currency cost display — restore the
   entered costs so the catalog reads correctly. */
for (const sku of Object.keys(P)) await pg.query("UPDATE products SET cost_price=$1 WHERE id=$2", [P[sku].cost, P[sku].id]);

console.log("DONE", counts);
await pg.end();

import { q, q1, num, r2, today } from "@/lib/sql";
import type { L2 } from "@/lib/i18n";
import { scopedBranchId } from "@/lib/branch";

// Branch-bound users (non-HQ with a home/session branch) only ever see
// their own branch's documents in reports — same rule as the CRUD lists.
const bs = (user: any, col = "branch_id") => { const b = user ? scopedBranchId(user) : null; return b != null ? ` AND ${col} = ${b}` : ""; };
const bsc = (user: any, col = "branch_id") => { const b = user ? scopedBranchId(user) : null; return b != null ? ` AND (${col} IS NULL OR ${col} = ${b})` : ""; };
const bw = (user: any, col = "branch_id") => { const b = user ? scopedBranchId(user) : null; return b != null ? ` WHERE (${col} IS NULL OR ${col} = ${b})` : ""; };
const custScope = (user: any, custCol = "customer_id") => { const b = user ? scopedBranchId(user) : null; return b != null ? ` AND EXISTS (SELECT 1 FROM customers cc WHERE cc.id = ${custCol} AND (cc.branch_id IS NULL OR cc.branch_id = ${b}))` : ""; };
const empScope = (user: any, alias = "e") => { const b = user ? scopedBranchId(user) : null; return b != null ? ` AND EXISTS (SELECT 1 FROM users uu WHERE uu.id = ${alias}.user_id AND (uu.branch_id IS NULL OR uu.branch_id = ${b}))` : ""; };

export interface Col { key: string; label: L2; type?: "text" | "money" | "number" | "percent" | "date" | "status"; alt?: string }
export interface Report {
  columns: Col[]; rows: Record<string, any>[]; summary?: { label: L2; value: number; type?: "money" | "number" | "percent" }[];
  chart?: { x: string; y: string[]; type: "bar" | "line" };
}
export interface ReportDef { key: string; mod: string; title: L2; desc: L2; dates: "range" | "asof" | "none"; run: (from: string, to: string, user?: any) => Promise<Report> }

const J = `FROM journal_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id`;
const money = (key: string, en: string, ar: string): Col => ({ key, label: [en, ar], type: "money" });
const text = (key: string, en: string, ar: string, alt?: string): Col => ({ key, label: [en, ar], type: "text", alt });
const numc = (key: string, en: string, ar: string): Col => ({ key, label: [en, ar], type: "number" });
const pct = (key: string, en: string, ar: string): Col => ({ key, label: [en, ar], type: "percent" });

const REVENUE = `CASE WHEN a.type='revenue' THEN l.credit-l.debit ELSE 0 END`;
const EXPENSE = `CASE WHEN a.type='expense' THEN l.debit-l.credit ELSE 0 END`;

async function plTotals(from: string, to: string) {
  const r = await q1(`SELECT COALESCE(SUM(${REVENUE}),0) AS rev, COALESCE(SUM(${EXPENSE}),0) AS exp ${J} WHERE e.entry_date BETWEEN $1 AND $2`, [from, to]);
  return { rev: num(r.rev), exp: num(r.exp) };
}

export const REPORTS: ReportDef[] = [
  {
    key: "sales_summary", mod: "sales", title: ["Sales summary by month", "ملخص المبيعات الشهري"], desc: ["Issued invoices grouped by month", "الفواتير الصادرة مجمعة حسب الشهر"], dates: "range",
    run: async (from, to, user) => {
      const rows = await q(`SELECT to_char(issue_date,'YYYY-MM') AS month, COUNT(*)::int AS invoices, SUM(subtotal-discount_amount) AS net, SUM(tax_amount) AS tax, SUM(total) AS total, SUM(paid_amount) AS paid, SUM(total-paid_amount) AS outstanding
        FROM invoices WHERE status IN ('issued','partial','paid') AND issue_date BETWEEN $1 AND $2${bs(user)} GROUP BY 1 ORDER BY 1`, [from, to]);
      return { columns: [text("month", "Month", "الشهر"), numc("invoices", "Invoices", "الفواتير"), money("net", "Net sales", "صافي المبيعات"), money("tax", "Tax", "الضريبة"), money("total", "Total", "الإجمالي"), money("paid", "Collected", "المحصّل"), money("outstanding", "Outstanding", "المتبقي")],
        rows, chart: { x: "month", y: ["net"], type: "bar" },
        summary: [{ label: ["Total sales", "إجمالي المبيعات"], value: r2(rows.reduce((s: number, r: any) => s + num(r.total), 0)), type: "money" }, { label: ["Collected", "المحصّل"], value: r2(rows.reduce((s: number, r: any) => s + num(r.paid), 0)), type: "money" }] };
    },
  },
  {
    key: "sales_by_rep", mod: "sales", title: ["Sales representative performance", "أداء مندوبي المبيعات"], desc: ["Revenue, collections and commissions per rep", "الإيرادات والتحصيل والعمولات لكل مندوب"], dates: "range",
    run: async (from, to, user) => {
      const rows = await q(`SELECT u.name AS rep, COUNT(i.id)::int AS invoices, COALESCE(SUM(i.subtotal-i.discount_amount),0) AS revenue, COALESCE(SUM(i.paid_amount),0) AS collected,
          COALESCE((SELECT SUM(amount) FROM commissions c WHERE c.user_id=u.id AND c.invoice_id IN (SELECT id FROM invoices WHERE issue_date BETWEEN $1 AND $2${bs(user)})),0) AS commission,
          (SELECT COUNT(*)::int FROM quotes qq WHERE qq.sales_rep_id=u.id AND qq.issue_date BETWEEN $1 AND $2${bs(user, "qq.branch_id")}) AS quotes
        FROM users u LEFT JOIN invoices i ON i.sales_rep_id=u.id AND i.status IN ('issued','partial','paid') AND i.issue_date BETWEEN $1 AND $2${bs(user, "i.branch_id")}
        WHERE (u.role_key IN ('sales_rep','sales_manager') OR i.id IS NOT NULL)${bsc(user, "u.branch_id")} GROUP BY u.id ORDER BY revenue DESC`, [from, to]);
      return { columns: [text("rep", "Sales rep", "المندوب"), numc("quotes", "Quotes", "العروض"), numc("invoices", "Invoices", "الفواتير"), money("revenue", "Revenue", "الإيرادات"), money("collected", "Collected", "المحصّل"), money("commission", "Commission", "العمولة")], rows, chart: { x: "rep", y: ["revenue"], type: "bar" } };
    },
  },
  {
    key: "sales_by_customer", mod: "sales", title: ["Customer report", "تقرير العملاء"], desc: ["Revenue, balances and projects per customer", "الإيرادات والأرصدة والمشاريع لكل عميل"], dates: "range",
    run: async (from, to, user) => {
      const rows = await q(`SELECT c.code, c.name, c.type, COUNT(DISTINCT i.id)::int AS invoices, COALESCE(SUM(i.subtotal-i.discount_amount),0) AS revenue, COALESCE(SUM(i.total-i.paid_amount),0) AS outstanding,
          (SELECT COUNT(*)::int FROM projects p WHERE p.customer_id=c.id) AS projects
        FROM customers c LEFT JOIN invoices i ON i.customer_id=c.id AND i.status IN ('issued','partial','paid') AND i.issue_date BETWEEN $1 AND $2${bs(user, "i.branch_id")}${bw(user, "c.branch_id")} GROUP BY c.id ORDER BY revenue DESC, c.name`, [from, to]);
      return { columns: [text("code", "Code", "الرمز"), text("name", "Customer", "العميل"), { key: "type", label: ["Type", "النوع"], type: "status" }, numc("projects", "Projects", "المشاريع"), numc("invoices", "Invoices", "الفواتير"), money("revenue", "Revenue", "الإيرادات"), money("outstanding", "Outstanding", "المتبقي")], rows };
    },
  },
  {
    key: "quotes_conversion", mod: "sales", title: ["Quotation pipeline", "مسار عروض الأسعار"], desc: ["Quotes by status and conversion", "عروض الأسعار حسب الحالة ونسبة التحويل"], dates: "range",
    run: async (from, to, user) => {
      const rows = await q(`SELECT status, COUNT(*)::int AS count, COALESCE(SUM(total),0) AS value FROM quotes WHERE issue_date BETWEEN $1 AND $2${bs(user)} GROUP BY status ORDER BY count DESC`, [from, to]);
      const tot = rows.reduce((s: number, r: any) => s + r.count, 0);
      const conv = rows.filter((r: any) => ["converted", "accepted"].includes(r.status)).reduce((s: number, r: any) => s + r.count, 0);
      return { columns: [{ key: "status", label: ["Status", "الحالة"], type: "status" }, numc("count", "Quotes", "العروض"), money("value", "Value", "القيمة")], rows, chart: { x: "status", y: ["count"], type: "bar" },
        summary: [{ label: ["Total quotes", "إجمالي العروض"], value: tot, type: "number" }, { label: ["Conversion rate", "نسبة التحويل"], value: tot ? r2((conv / tot) * 100) : 0, type: "percent" }] };
    },
  },
  {
    key: "profit_loss", mod: "finance", title: ["Income statement (P&L)", "قائمة الدخل"], desc: ["Revenue and expenses for the period", "الإيرادات والمصروفات خلال الفترة"], dates: "range",
    run: async (from, to) => {
      const rows = await q(`SELECT a.code, a.name, a.name_ar, a.type, SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit ELSE l.debit-l.credit END) AS amount ${J}
        WHERE a.type IN ('revenue','expense') AND e.entry_date BETWEEN $1 AND $2 GROUP BY a.id HAVING ABS(SUM(l.debit-l.credit)) > 0.001 ORDER BY a.type DESC, a.code`, [from, to]);
      const t = await plTotals(from, to);
      return { columns: [text("code", "Code", "الرمز"), text("name", "Account", "الحساب", "nameAr"), { key: "type", label: ["Type", "النوع"], type: "status" }, money("amount", "Amount", "المبلغ")], rows,
        summary: [{ label: ["Revenue", "الإيرادات"], value: r2(t.rev), type: "money" }, { label: ["Expenses", "المصروفات"], value: r2(t.exp), type: "money" }, { label: ["Net profit", "صافي الربح"], value: r2(t.rev - t.exp), type: "money" },
          { label: ["Net margin", "هامش الربح"], value: t.rev ? r2(((t.rev - t.exp) / t.rev) * 100) : 0, type: "percent" }] };
    },
  },
  {
    key: "balance_sheet", mod: "finance", title: ["Balance sheet", "الميزانية العمومية"], desc: ["Assets, liabilities and equity as of date", "الأصول والخصوم وحقوق الملكية حتى تاريخ"], dates: "asof",
    run: async (_f, to) => {
      const rows = await q(`SELECT a.code, a.name, a.name_ar, a.type, SUM(CASE WHEN a.type='asset' THEN l.debit-l.credit ELSE l.credit-l.debit END) AS amount ${J}
        WHERE a.type IN ('asset','liability','equity') AND e.entry_date <= $1 GROUP BY a.id HAVING ABS(SUM(l.debit-l.credit)) > 0.001 ORDER BY a.code`, [to]);
      const t = await plTotals("1900-01-01", to);
      const ni = r2(t.rev - t.exp);
      if (Math.abs(ni) > 0.001) rows.push({ code: "—", name: "Current earnings (net income)", nameAr: "أرباح الفترة (صافي الدخل)", type: "equity", amount: ni });
      const sum = (type: string) => r2(rows.filter((r: any) => r.type === type).reduce((s: number, r: any) => s + num(r.amount), 0));
      return { columns: [text("code", "Code", "الرمز"), text("name", "Account", "الحساب", "nameAr"), { key: "type", label: ["Section", "القسم"], type: "status" }, money("amount", "Balance", "الرصيد")], rows,
        summary: [{ label: ["Total assets", "إجمالي الأصول"], value: sum("asset"), type: "money" }, { label: ["Total liabilities", "إجمالي الخصوم"], value: sum("liability"), type: "money" }, { label: ["Total equity", "إجمالي حقوق الملكية"], value: sum("equity"), type: "money" }] };
    },
  },
  {
    key: "trial_balance", mod: "finance", title: ["Trial balance", "ميزان المراجعة"], desc: ["Debit/credit balances per account", "أرصدة الحسابات المدينة والدائنة"], dates: "asof",
    run: async (_f, to) => {
      const rows = await q(`SELECT a.code, a.name, a.name_ar, a.type, SUM(l.debit) AS total_debit, SUM(l.credit) AS total_credit,
          GREATEST(SUM(l.debit-l.credit),0) AS debit, GREATEST(SUM(l.credit-l.debit),0) AS credit ${J} WHERE e.entry_date <= $1 GROUP BY a.id HAVING ABS(SUM(l.debit))+ABS(SUM(l.credit)) > 0 ORDER BY a.code`, [to]);
      const d = r2(rows.reduce((s: number, r: any) => s + num(r.debit), 0)), c = r2(rows.reduce((s: number, r: any) => s + num(r.credit), 0));
      return { columns: [text("code", "Code", "الرمز"), text("name", "Account", "الحساب", "nameAr"), money("totalDebit", "Total debit", "مجموع المدين"), money("totalCredit", "Total credit", "مجموع الدائن"), money("debit", "Debit balance", "رصيد مدين"), money("credit", "Credit balance", "رصيد دائن")], rows,
        summary: [{ label: ["Debit balances", "الأرصدة المدينة"], value: d, type: "money" }, { label: ["Credit balances", "الأرصدة الدائنة"], value: c, type: "money" }, { label: ["Difference", "الفرق"], value: r2(d - c), type: "money" }] };
    },
  },
  {
    key: "cash_flow", mod: "finance", title: ["Cash flow statement", "قائمة التدفقات النقدية"], desc: ["Monthly inflows and outflows on cash & bank accounts", "التدفقات الداخلة والخارجة على الصندوق والبنوك"], dates: "range",
    run: async (from, to) => {
      const rows = await q(`SELECT to_char(e.entry_date,'YYYY-MM') AS month, SUM(l.debit) AS inflow, SUM(l.credit) AS outflow, SUM(l.debit-l.credit) AS net ${J}
        WHERE a.subtype IN ('cash','bank') AND e.entry_date BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 1`, [from, to]);
      const open = await q1(`SELECT COALESCE(SUM(l.debit-l.credit),0) AS b ${J} WHERE a.subtype IN ('cash','bank') AND e.entry_date < $1`, [from]);
      let run = num(open.b);
      for (const r of rows) { run += num(r.net); r.closing = r2(run); }
      return { columns: [text("month", "Month", "الشهر"), money("inflow", "Cash in", "التدفق الداخل"), money("outflow", "Cash out", "التدفق الخارج"), money("net", "Net", "الصافي"), money("closing", "Closing balance", "الرصيد الختامي")], rows, chart: { x: "month", y: ["inflow", "outflow"], type: "bar" },
        summary: [{ label: ["Opening balance", "الرصيد الافتتاحي"], value: r2(num(open.b)), type: "money" }, { label: ["Closing balance", "الرصيد الختامي"], value: r2(run), type: "money" }] };
    },
  },
  {
    key: "vat", mod: "finance", title: ["Tax (VAT) report", "تقرير الضريبة"], desc: ["Output vs input tax for the period", "ضريبة المخرجات مقابل المدخلات"], dates: "range",
    run: async (from, to, user) => {
      const rows = await q(`SELECT 'invoice' AS source, number AS ref, issue_date AS date, tax_amount AS output_tax, 0 AS input_tax FROM invoices WHERE status IN ('issued','partial','paid') AND tax_amount<>0 AND issue_date BETWEEN $1 AND $2${bs(user)}
        UNION ALL SELECT 'supplier_invoice', number, issue_date, 0, tax_amount FROM supplier_invoices WHERE status IN ('posted','partial','paid') AND tax_amount<>0 AND issue_date BETWEEN $1 AND $2
        UNION ALL SELECT 'expense', number, expense_date, 0, tax_amount FROM expenses WHERE status='paid' AND tax_amount<>0 AND expense_date BETWEEN $1 AND $2 ORDER BY 3`, [from, to]);
      const o = r2(rows.reduce((s: number, r: any) => s + num(r.outputTax), 0)), i = r2(rows.reduce((s: number, r: any) => s + num(r.inputTax), 0));
      return { columns: [{ key: "source", label: ["Source", "المصدر"], type: "status" }, text("ref", "Reference", "المرجع"), { key: "date", label: ["Date", "التاريخ"], type: "date" }, money("outputTax", "Output tax", "ضريبة المخرجات"), money("inputTax", "Input tax", "ضريبة المدخلات")], rows,
        summary: [{ label: ["Output tax", "ضريبة المخرجات"], value: o, type: "money" }, { label: ["Input tax", "ضريبة المدخلات"], value: i, type: "money" }, { label: ["Net payable", "الصافي المستحق"], value: r2(o - i), type: "money" }] };
    },
  },
  {
    key: "ar_aging", mod: "finance", title: ["Accounts receivable aging", "أعمار الذمم المدينة"], desc: ["Outstanding customer invoices by age", "فواتير العملاء المستحقة حسب العمر"], dates: "none",
    run: async (_from, _to, user) => aging("invoices", "customers", "customer_id", "issued','partial", user),
  },
  {
    key: "ap_aging", mod: "finance", title: ["Accounts payable aging", "أعمار الذمم الدائنة"], desc: ["Outstanding supplier invoices by age", "فواتير الموردين المستحقة حسب العمر"], dates: "none",
    run: async (_from, _to, user) => aging("supplier_invoices", "suppliers", "supplier_id", "posted','partial", user),
  },
  {
    key: "project_profitability", mod: "projects", title: ["Project profitability", "ربحية المشاريع"], desc: ["Revenue vs cost per project (from the ledger)", "الإيرادات مقابل التكاليف لكل مشروع (من دفتر الأستاذ)"], dates: "none",
    run: async (_f: string, _t: string, user?: any) => {
      const rows = await q(`SELECT p.code, p.name, c.name AS customer, p.status, p.contract_value,
          COALESCE(SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit END),0) AS revenue,
          COALESCE(SUM(CASE WHEN a.sys_key='cogs' THEN l.debit-l.credit END),0) AS materials,
          COALESCE(SUM(CASE WHEN a.type='expense' AND a.sys_key IS DISTINCT FROM 'cogs' THEN l.debit-l.credit END),0) AS other_costs
        FROM projects p JOIN customers c ON c.id=p.customer_id LEFT JOIN journal_lines l ON l.project_id=p.id LEFT JOIN accounts a ON a.id=l.account_id${bw(user, "c.branch_id")} GROUP BY p.id, c.name ORDER BY p.code`);
      for (const r of rows) { r.profit = r2(num(r.revenue) - num(r.materials) - num(r.otherCosts)); r.margin = num(r.revenue) ? r2((r.profit / num(r.revenue)) * 100) : 0; }
      return { columns: [text("code", "Code", "الرمز"), text("name", "Project", "المشروع"), text("customer", "Customer", "العميل"), { key: "status", label: ["Status", "الحالة"], type: "status" }, money("contractValue", "Contract", "قيمة العقد"), money("revenue", "Invoiced revenue", "الإيراد المفوتر"), money("materials", "Materials cost", "تكلفة المواد"), money("otherCosts", "Other costs", "تكاليف أخرى"), money("profit", "Profit", "الربح"), pct("margin", "Margin", "الهامش")], rows,
        chart: { x: "code", y: ["revenue", "profit"], type: "bar" } };
    },
  },
  {
    key: "project_status", mod: "projects", title: ["Projects status & delays", "حالة المشاريع والتأخير"], desc: ["Progress and schedule variance", "التقدم وانحراف الجدول الزمني"], dates: "none",
    run: async (_f: string, _t: string, user?: any) => {
      const rows = await q(`SELECT p.code, p.name, p.type, p.status, p.capacity_kw, p.progress, p.start_date, p.end_date, u.name AS manager,
          CASE WHEN p.status NOT IN ('delivered','cancelled') AND p.end_date < CURRENT_DATE THEN (CURRENT_DATE - p.end_date) ELSE 0 END AS days_late
        FROM projects p LEFT JOIN users u ON u.id=p.manager_id WHERE 1=1${custScope(user, "p.customer_id")} ORDER BY days_late DESC, p.code`);
      return { columns: [text("code", "Code", "الرمز"), text("name", "Project", "المشروع"), { key: "type", label: ["Type", "النوع"], type: "status" }, { key: "status", label: ["Status", "الحالة"], type: "status" }, numc("capacityKw", "kWp", "kWp"), pct("progress", "Progress", "الإنجاز"), { key: "endDate", label: ["Planned end", "الانتهاء المخطط"], type: "date" }, numc("daysLate", "Days late", "أيام التأخير"), text("manager", "Manager", "المدير")], rows, chart: { x: "code", y: ["progress"], type: "bar" } };
    },
  },
  {
    key: "inventory_valuation", mod: "inventory", title: ["Inventory valuation & stock levels", "تقييم المخزون ومستوياته"], desc: ["Quantity on hand, value and reorder status", "الكميات والقيمة وحالة إعادة الطلب"], dates: "none",
    run: async (_f: string, _t: string, user?: any) => {
      const sb2 = user ? scopedBranchId(user) : null;
      const wh = sb2 != null ? `m.warehouse_id IN (SELECT id FROM warehouses WHERE branch_id IS NULL OR branch_id = ${sb2})` : "TRUE";
      const sq = `COALESCE(SUM(CASE WHEN ${wh} THEN m.quantity ELSE 0 END),0)`;
      const rows = await q(`SELECT p.sku, p.name, p.category, p.unit, ${sq} AS qty, p.cost_price, ${sq}*p.cost_price AS value, p.reorder_level,
          CASE WHEN p.reorder_level > 0 AND ${sq} <= p.reorder_level THEN 'low' ELSE 'ok' END AS state
        FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id WHERE p.is_active GROUP BY p.id ORDER BY p.category, p.sku`);
      return { columns: [text("sku", "SKU", "الرمز"), text("name", "Product", "المنتج"), { key: "category", label: ["Category", "الفئة"], type: "status" }, numc("qty", "On hand", "المتوفر"), money("costPrice", "Avg cost", "متوسط التكلفة"), money("value", "Value", "القيمة"), numc("reorderLevel", "Reorder level", "حد الطلب"), { key: "state", label: ["State", "الحالة"], type: "status" }], rows,
        summary: [{ label: ["Inventory value", "قيمة المخزون"], value: r2(rows.reduce((s: number, r: any) => s + num(r.value), 0)), type: "money" }, { label: ["Low-stock items", "أصناف منخفضة"], value: rows.filter((r: any) => r.state === "low").length, type: "number" }] };
    },
  },
  {
    key: "procurement_suppliers", mod: "procurement", title: ["Procurement & supplier performance", "المشتريات وأداء الموردين"], desc: ["Orders, deliveries on time and ratings", "الأوامر والتسليم في الموعد والتقييم"], dates: "range",
    run: async (from, to) => {
      const rows = await q(`SELECT s.code, s.name, COUNT(DISTINCT po.id)::int AS orders, COALESCE(SUM(DISTINCT po.total),0) AS total,
          (SELECT COUNT(*)::int FROM goods_receipts g JOIN purchase_orders p2 ON p2.id=g.order_id WHERE p2.supplier_id=s.id AND g.receipt_date <= COALESCE(p2.expected_date, g.receipt_date)) AS on_time,
          (SELECT COUNT(*)::int FROM goods_receipts g JOIN purchase_orders p2 ON p2.id=g.order_id WHERE p2.supplier_id=s.id) AS receipts, s.rating
        FROM suppliers s LEFT JOIN purchase_orders po ON po.supplier_id=s.id AND po.status NOT IN ('draft','cancelled','rejected') AND po.order_date BETWEEN $1 AND $2 GROUP BY s.id ORDER BY total DESC`, [from, to]);
      for (const r of rows) r.onTimePct = r.receipts ? r2((r.onTime / r.receipts) * 100) : 0;
      return { columns: [text("code", "Code", "الرمز"), text("name", "Supplier", "المورد"), numc("orders", "Orders", "الأوامر"), money("total", "Order value", "قيمة الأوامر"), numc("receipts", "Deliveries", "التسليمات"), pct("onTimePct", "On-time", "في الموعد"), numc("rating", "Rating", "التقييم")], rows, chart: { x: "name", y: ["total"], type: "bar" } };
    },
  },
  {
    key: "hr_headcount", mod: "hr", title: ["Employees & payroll by department", "الموظفون والرواتب حسب القسم"], desc: ["Headcount and salary cost", "عدد الموظفين وتكلفة الرواتب"], dates: "none",
    run: async (_f: string, _t: string, user?: any) => {
      const rows = await q(`SELECT COALESCE(d.name,'—') AS department, COUNT(e.id)::int AS headcount, COALESCE(SUM(e.base_salary),0) AS base, COALESCE(SUM(e.allowances),0) AS allowances
        FROM employees e LEFT JOIN departments d ON d.id=e.department_id WHERE e.status='active'${empScope(user, "e")} GROUP BY d.name ORDER BY headcount DESC`);
      return { columns: [text("department", "Department", "القسم"), numc("headcount", "Employees", "الموظفون"), money("base", "Base salaries", "الرواتب الأساسية"), money("allowances", "Allowances", "البدلات")], rows, chart: { x: "department", y: ["headcount"], type: "bar" } };
    },
  },
  {
    key: "attendance_summary", mod: "hr", title: ["Attendance summary", "ملخص الحضور"], desc: ["Presence, lateness and absence per employee", "الحضور والتأخير والغياب لكل موظف"], dates: "range",
    run: async (from, to, user) => {
      const rows = await q(`SELECT e.code, e.name, COUNT(*) FILTER (WHERE a.status='present')::int AS present, COUNT(*) FILTER (WHERE a.status='late')::int AS late, COUNT(*) FILTER (WHERE a.status='absent')::int AS absent, COUNT(*) FILTER (WHERE a.status='leave')::int AS leave
        FROM employees e LEFT JOIN attendance a ON a.employee_id=e.id AND a.work_date BETWEEN $1 AND $2 WHERE e.status='active'${empScope(user, "e")} GROUP BY e.id ORDER BY e.name`, [from, to]);
      return { columns: [text("code", "Code", "الرمز"), text("name", "Employee", "الموظف"), numc("present", "Present", "حاضر"), numc("late", "Late", "متأخر"), numc("absent", "Absent", "غائب"), numc("leave", "Leave", "إجازة")], rows };
    },
  },
  {
    key: "team_performance", mod: "ops", title: ["Team performance", "أداء الفرق"], desc: ["Tasks, field visits and hours per employee", "المهام والزيارات والساعات لكل موظف"], dates: "range",
    run: async (from, to, user) => {
      const rows = await q(`SELECT u.name, u.role_key,
          (SELECT COUNT(*)::int FROM tasks t WHERE t.assignee_id=u.id AND t.due_date BETWEEN $1 AND $2) AS tasks,
          (SELECT COUNT(*)::int FROM tasks t WHERE t.assignee_id=u.id AND t.status='done' AND t.due_date BETWEEN $1 AND $2) AS done,
          (SELECT COUNT(*)::int FROM tasks t WHERE t.assignee_id=u.id AND t.status<>'done' AND t.due_date < CURRENT_DATE) AS overdue,
          (SELECT COUNT(*)::int FROM field_visits v WHERE (v.team_lead_id=u.id OR v.member_ids @> to_jsonb(u.id)) AND v.status='completed' AND v.scheduled_at::date BETWEEN $1 AND $2) AS visits,
          (SELECT COALESCE(SUM(hours_worked),0) FROM field_visits v WHERE (v.team_lead_id=u.id OR v.member_ids @> to_jsonb(u.id)) AND v.status='completed' AND v.scheduled_at::date BETWEEN $1 AND $2) AS hours,
          (SELECT COUNT(*)::int FROM maintenance_requests m WHERE m.assigned_to=u.id AND m.status IN ('resolved','closed') AND m.created_at::date BETWEEN $1 AND $2) AS maintenance
        FROM users u WHERE u.is_active${bsc(user, "u.branch_id")} ORDER BY done DESC, u.name`, [from, to]);
      for (const r of rows) r.completion = r.tasks ? r2((r.done / r.tasks) * 100) : 0;
      return { columns: [text("name", "Employee", "الموظف"), { key: "roleKey", label: ["Role", "الدور"], type: "status" }, numc("tasks", "Tasks", "المهام"), numc("done", "Done", "المنجز"), pct("completion", "Completion", "نسبة الإنجاز"), numc("overdue", "Overdue", "المتأخر"), numc("visits", "Visits", "الزيارات"), numc("hours", "Field hours", "ساعات ميدانية"), numc("maintenance", "Maintenance closed", "صيانة منجزة")], rows, chart: { x: "name", y: ["done"], type: "bar" } };
    },
  },
  {
    key: "period_comparison", mod: "finance", title: ["Period comparison", "مقارنة الفترات"], desc: ["Selected period vs the previous period of equal length", "الفترة المحددة مقابل الفترة السابقة المماثلة"], dates: "range",
    run: async (from, to, user) => {
      const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1);
      const pTo = new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10);
      const pFrom = new Date(Date.parse(pTo) - (days - 1) * 86400000).toISOString().slice(0, 10);
      const metrics = async (a: string, b: string) => {
        const t = await plTotals(a, b);
        const one = async (sql: string) => num((await q1(sql, [a, b])).v);
        return {
          revenue: t.rev, expenses: t.exp, profit: t.rev - t.exp,
          invoiced: await one(`SELECT COALESCE(SUM(total),0) AS v FROM invoices WHERE status IN ('issued','partial','paid') AND issue_date BETWEEN $1 AND $2${bs(user)}`),
          collected: await one("SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE direction='in' AND status='posted' AND payment_date BETWEEN $1 AND $2"),
          quotes: await one(`SELECT COUNT(*) AS v FROM quotes WHERE issue_date BETWEEN $1 AND $2${bs(user)}`),
          customers: await one(`SELECT COUNT(*) AS v FROM customers WHERE created_at::date BETWEEN $1 AND $2${bsc(user)}`),
          projects: await one(`SELECT COUNT(*) AS v FROM projects WHERE created_at::date BETWEEN $1 AND $2${custScope(user)}`),
          delivered: await one(`SELECT COUNT(*) AS v FROM projects WHERE actual_end_date BETWEEN $1 AND $2${custScope(user)}`),
          purchases: await one("SELECT COALESCE(SUM(total),0) AS v FROM purchase_orders WHERE status NOT IN ('draft','cancelled','rejected') AND order_date BETWEEN $1 AND $2"),
        } as Record<string, number>;
      };
      const cur = await metrics(from, to), prev = await metrics(pFrom, pTo);
      const labels: Record<string, [string, string, string]> = {
        revenue: ["Revenue", "الإيرادات", "money"], expenses: ["Expenses", "المصروفات", "money"], profit: ["Net profit", "صافي الربح", "money"], invoiced: ["Invoiced", "المفوتر", "money"], collected: ["Collected", "المحصّل", "money"],
        purchases: ["Purchases", "المشتريات", "money"], quotes: ["Quotes issued", "عروض الأسعار", "number"], customers: ["New customers", "عملاء جدد", "number"], projects: ["New projects", "مشاريع جديدة", "number"], delivered: ["Projects delivered", "مشاريع مسلّمة", "number"],
      };
      const rows = Object.keys(labels).map((k) => ({ metric: labels[k][0], metricAr: labels[k][1], current: r2(cur[k]), previous: r2(prev[k]), change: r2(cur[k] - prev[k]), changePct: prev[k] ? r2(((cur[k] - prev[k]) / Math.abs(prev[k])) * 100) : (cur[k] ? 100 : 0) }));
      return { columns: [text("metric", "Metric", "المؤشر", "metricAr"), numc("current", `Current (${from} → ${to})`, `الحالية (${from} ← ${to})`), numc("previous", `Previous (${pFrom} → ${pTo})`, `السابقة (${pFrom} ← ${pTo})`), numc("change", "Change", "التغير"), pct("changePct", "Change %", "نسبة التغير")], rows, chart: { x: "metric", y: ["current", "previous"], type: "bar" } };
    },
  },
  {
    key: "warranty_expiry", mod: "maintenance", title: ["Warranties & equipment life", "الضمانات وعمر الأجهزة"], desc: ["Warranty end dates and life consumed", "تواريخ انتهاء الضمان ونسبة العمر المستهلك"], dates: "none",
    run: async (_f: string, _t: string, user?: any) => {
      const rows = await q(`SELECT s.name AS system, c.name AS customer, w.title, w.type, w.start_date, w.end_date, (w.end_date - CURRENT_DATE) AS days_left, w.expected_life_years,
          CASE WHEN w.expected_life_years > 0 THEN LEAST(100, ROUND(((CURRENT_DATE - w.start_date)::numeric / (w.expected_life_years*365)) * 100)) ELSE NULL END AS life_used
        FROM warranties w JOIN installed_systems s ON s.id=w.system_id JOIN customers c ON c.id=s.customer_id${bw(user, "c.branch_id")} ORDER BY w.end_date`);
      return { columns: [text("system", "System", "النظام"), text("customer", "Customer", "العميل"), text("title", "Item", "البند"), { key: "type", label: ["Type", "النوع"], type: "status" }, { key: "endDate", label: ["Warranty end", "نهاية الضمان"], type: "date" }, numc("daysLeft", "Days left", "الأيام المتبقية"), pct("lifeUsed", "Life used", "العمر المستهلك")], rows };
    },
  },
  {
    key: "maintenance_summary", mod: "maintenance", title: ["Maintenance & after-sales", "الصيانة وخدمة ما بعد البيع"], desc: ["Requests by kind and status", "الطلبات حسب النوع والحالة"], dates: "range",
    run: async (from, to) => {
      const rows = await q(`SELECT kind, status, COUNT(*)::int AS count, COALESCE(SUM(labor_cost),0) AS labor,
          COALESCE(AVG(EXTRACT(EPOCH FROM (resolved_at - created_at))/3600) FILTER (WHERE resolved_at IS NOT NULL),0) AS avg_hours
        FROM maintenance_requests WHERE created_at::date BETWEEN $1 AND $2 GROUP BY kind, status ORDER BY kind, status`, [from, to]);
      return { columns: [{ key: "kind", label: ["Kind", "النوع"], type: "status" }, { key: "status", label: ["Status", "الحالة"], type: "status" }, numc("count", "Requests", "الطلبات"), money("labor", "Labor cost", "تكلفة العمالة"), numc("avgHours", "Avg. resolution (h)", "متوسط الحل (ساعة)")], rows };
    },
  },
];

async function aging(table: string, partyTable: string, partyCol: string, statuses: string, user?: any): Promise<Report> {
  // Branch users only see their own branch's documents (invoices carry branch_id; supplier invoices don't).
  const scope = user ? (await import("@/lib/branch")).scopedBranchId(user) : null;
  const branchFilter = scope != null && table === "invoices" ? ` AND i.branch_id = ${scope}` : "";
  const rows = await q(`SELECT p.code, p.name,
      COALESCE(SUM(CASE WHEN COALESCE(i.due_date, i.issue_date) >= CURRENT_DATE THEN i.total-i.paid_amount END),0) AS current,
      COALESCE(SUM(CASE WHEN CURRENT_DATE - COALESCE(i.due_date,i.issue_date) BETWEEN 1 AND 30 THEN i.total-i.paid_amount END),0) AS d30,
      COALESCE(SUM(CASE WHEN CURRENT_DATE - COALESCE(i.due_date,i.issue_date) BETWEEN 31 AND 60 THEN i.total-i.paid_amount END),0) AS d60,
      COALESCE(SUM(CASE WHEN CURRENT_DATE - COALESCE(i.due_date,i.issue_date) BETWEEN 61 AND 90 THEN i.total-i.paid_amount END),0) AS d90,
      COALESCE(SUM(CASE WHEN CURRENT_DATE - COALESCE(i.due_date,i.issue_date) > 90 THEN i.total-i.paid_amount END),0) AS d90plus,
      COALESCE(SUM(i.total-i.paid_amount),0) AS total
    FROM ${table} i JOIN ${partyTable} p ON p.id=i.${partyCol} WHERE i.status IN ('${statuses}')${branchFilter} GROUP BY p.id HAVING SUM(i.total-i.paid_amount) > 0.004 ORDER BY total DESC`);
  return { columns: [text("code", "Code", "الرمز"), text("name", "Name", "الاسم"), money("current", "Not due", "غير مستحق"), money("d30", "1–30", "1–30"), money("d60", "31–60", "31–60"), money("d90", "61–90", "61–90"), money("d90plus", "90+", "+90"), money("total", "Total", "الإجمالي")], rows,
    summary: [{ label: ["Total outstanding", "إجمالي المتبقي"], value: r2(rows.reduce((s: number, r: any) => s + num(r.total), 0)), type: "money" }] };
}

export const REPORT_MAP = Object.fromEntries(REPORTS.map((r) => [r.key, r]));
export const defaultRange = () => {
  const t = today();
  return { from: t.slice(0, 4) + "-01-01", to: t };
};

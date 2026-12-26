import { q1, type Db } from "@/lib/sql";
import { ROLE_DEFS } from "@/lib/rbac";
import { pool } from "@/db";

type A = [string, string, string, string, string, string?, string?]; // code, name, nameAr, type, sysKey, subtype, parentCode
const ACCOUNTS: A[] = [
  ["1000", "Assets", "الأصول", "asset", ""],
  ["1110", "Cash on hand", "الصندوق", "asset", "cash", "cash"],
  ["1120", "Bank account", "الحساب البنكي", "asset", "bank", "bank"],
  ["1200", "Accounts receivable", "الذمم المدينة (العملاء)", "asset", "ar"],
  ["1300", "Inventory", "المخزون", "asset", "inventory"],
  ["1400", "VAT receivable (input)", "ضريبة القيمة المضافة - مدخلات", "asset", "vat_in"],
  ["2000", "Liabilities", "الخصوم", "liability", ""],
  ["2100", "Accounts payable", "الذمم الدائنة (الموردون)", "liability", "ap"],
  ["2200", "VAT payable (output)", "ضريبة القيمة المضافة - مخرجات", "liability", "vat_out"],
  ["2300", "Customer advances", "دفعات مقدمة من العملاء", "liability", "advances"],
  ["3000", "Equity", "حقوق الملكية", "equity", ""],
  ["3100", "Owner's capital", "رأس المال", "equity", "capital"],
  ["3200", "Retained earnings", "الأرباح المحتجزة", "equity", "retained"],
  ["4000", "Revenue", "الإيرادات", "revenue", ""],
  ["4100", "Sales revenue - solar projects", "إيرادات مبيعات ومشاريع الطاقة الشمسية", "revenue", "sales"],
  ["4200", "Service & maintenance revenue", "إيرادات الصيانة والخدمات", "revenue", "service_rev"],
  ["5000", "Cost of sales", "تكلفة المبيعات", "expense", ""],
  ["5100", "Project materials cost", "تكلفة مواد المشاريع", "expense", "cogs"],
  ["5200", "Project direct expenses", "مصروفات مباشرة للمشاريع", "expense", "project_exp"],
  ["6000", "Operating expenses", "المصروفات التشغيلية", "expense", ""],
  ["6100", "Salaries & wages", "الرواتب والأجور", "expense", "salaries_exp"],
  ["6200", "Sales commissions", "عمولات المبيعات", "expense", "commission_exp"],
  ["6300", "Rent", "الإيجارات", "expense", "rent_exp"],
  ["6400", "Utilities & communications", "المرافق والاتصالات", "expense", "utilities_exp"],
  ["6500", "Transport & fuel", "النقل والوقود", "expense", "transport_exp"],
  ["6600", "Marketing & advertising", "التسويق والإعلان", "expense", "marketing_exp"],
  ["6700", "Maintenance & spare parts", "الصيانة وقطع الغيار", "expense", "maint_exp"],
  ["6800", "Inventory adjustments", "تسويات المخزون", "expense", "inventory_adj"],
  ["6900", "Other expenses", "مصروفات أخرى", "expense", "other_exp"],
];

export async function seedReference(c: Db = pool as unknown as Db) {
  for (const r of ROLE_DEFS) {
    await c.query(
      `INSERT INTO roles (key, name, name_ar, permissions, is_system) VALUES ($1,$2,$3,$4,true) ON CONFLICT (key) DO NOTHING`,
      [r.key, r.name, r.nameAr, JSON.stringify(r.perms)]);
  }
  for (const a of ACCOUNTS) {
    await c.query(
      `INSERT INTO accounts (code, name, name_ar, type, sys_key, subtype, is_system) VALUES ($1,$2,$3,$4,$5,$6,true) ON CONFLICT (code) DO NOTHING`,
      [a[0], a[1], a[2], a[3], a[4] || null, a[5] ?? null]);
  }
  // group accounts as parents
  await c.query(`UPDATE accounts a SET parent_id = p.id FROM accounts p WHERE a.parent_id IS NULL AND length(a.code)=4 AND a.code <> p.code
                 AND p.code = substr(a.code,1,1) || '000' AND a.code NOT LIKE '%000'`);
  const flows: [string, string, number, { role: string; label: string }[]][] = [
    ["Purchase orders above 5,000", "purchase_order", 5000, [{ role: "finance_manager", label: "Finance review" }]],
    ["Purchase orders above 50,000", "purchase_order", 50000, [{ role: "finance_manager", label: "Finance review" }, { role: "general_manager", label: "General manager" }]],
    ["Expenses above 500", "expense", 500, [{ role: "finance_manager", label: "Finance review" }]],
    ["Leave requests", "leave_request", 0, [{ role: "hr_manager", label: "HR approval" }]],
    ["Quotations above 20,000", "quote", 20000, [{ role: "sales_manager", label: "Sales manager" }]],
    ["Purchase requests", "purchase_request", 0, [{ role: "project_manager", label: "Project manager" }]],
    ["Payroll", "payroll_run", 0, [{ role: "finance_manager", label: "Finance" }, { role: "general_manager", label: "General manager" }]],
    ["Sales commissions", "commission", 0, [{ role: "sales_manager", label: "Sales manager" }]],
  ];
  const n = await q1("SELECT COUNT(*)::int AS n FROM approval_flows", [], c);
  if (n.n === 0) {
    for (const f of flows) await c.query("INSERT INTO approval_flows (name, entity_type, min_amount, steps) VALUES ($1,$2,$3,$4)", [f[0], f[1], f[2], JSON.stringify(f[3])]);
  }
  const defaults: Record<string, unknown> = {
    company_name: "Rateena For Solar Solution", trading_name: "Rateena", company_website: "", primary_color: "#49D819", currency: "USD", tax_rate: 0, commission_rate: 2, default_peak_sun_hours: 5.5,
    warranty_alert_days: 60, invoice_terms_days: 30,
  };
  for (const [k, v] of Object.entries(defaults)) {
    await c.query("INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING", [k, JSON.stringify(v)]);
  }
  const w = await q1("SELECT COUNT(*)::int AS n FROM warehouses", [], c);
  if (w.n === 0) await c.query("INSERT INTO warehouses (code, name, location) VALUES ('WH-MAIN','Main warehouse','Head office')");
  for (const ch of [["whatsapp", "WhatsApp Business"], ["email", "Email (SMTP)"], ["sms", "SMS gateway"]]) {
    await c.query(`INSERT INTO integrations (channel, name) SELECT $1,$2 WHERE NOT EXISTS (SELECT 1 FROM integrations WHERE channel=$1)`, ch);
  }
}

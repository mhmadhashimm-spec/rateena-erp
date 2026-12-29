import type { L2 } from "@/lib/i18n";

export type FType = "text" | "textarea" | "number" | "money" | "date" | "datetime" | "select" | "ref" | "bool" | "email" | "tel" | "time" | "ids";
export interface F {
  k: string; l: L2; t: FType; req?: boolean; list?: boolean; ro?: boolean; hide?: boolean; enc?: boolean;
  opts?: string[]; ref?: string; def?: any; wide?: boolean; auto?: "user" | "today" | "now"; filter?: boolean; min?: number; max?: number;
}
export interface R {
  key: string; table: string; module: string; title: L2; singular: L2; fields: F[]; label: string[]; search: string[];
  sort?: string; number?: { field: string; prefix: string };
  allow?: { create?: boolean; update?: boolean; delete?: boolean };
  detail?: "salesdoc" | "purchasedoc" | "project" | "visit" | "generic" | "none";
  related?: { resource: string; fk: string; title: L2 }[];
  docs?: boolean; hiddenNav?: boolean; perm?: string; noTs?: boolean;
}

const f = (t: FType) => (k: string, en: string, ar: string, o: Partial<F> = {}): F => ({ k, l: [en, ar], t, ...o });
const txt = f("text"), area = f("textarea"), nm = f("number"), mon = f("money"), dt = f("date"), dtm = f("datetime"),
  sel = f("select"), ref = f("ref"), bool = f("bool"), eml = f("email"), tel = f("tel"), tm = f("time");
const R_ = (ref_: string, k: string, en: string, ar: string, o: Partial<F> = {}) => ref(k, en, ar, { ref: ref_, ...o });
const S = (k: string, en: string, ar: string, opts: string[], o: Partial<F> = {}) => sel(k, en, ar, { opts, ...o });
const userRef = (k: string, en: string, ar: string, o: Partial<F> = {}) => R_("users", k, en, ar, o);

const PRIORITY = ["low", "medium", "high", "urgent"];
const taxRate = nm("taxRate", "Tax rate % (blank = default)", "نسبة الضريبة % (فارغ = الافتراضية)", { min: 0 });

const salesDocFields = (statuses: string[], dateKey: string, dateEn: string, dateAr: string): F[] => [
  R_("customers", "customerId", "Customer", "العميل", { req: true, list: true }),
  R_("projects", "projectId", "Project", "المشروع"),
  S("status", "Status", "الحالة", statuses, { def: "draft", list: true, filter: true, ro: true }),
  dt(dateKey, dateEn, dateAr, { req: true, def: "today", list: true }),
  mon("discountAmount", "Overall discount", "خصم إجمالي", { def: 0 }),
  taxRate,
  mon("subtotal", "Subtotal", "المجموع", { ro: true, hide: true }), mon("taxAmount", "Tax amount", "قيمة الضريبة", { ro: true, hide: true }),
  mon("total", "Total", "الإجمالي", { ro: true, list: true, hide: true }),
  userRef("salesRepId", "Sales rep", "مندوب المبيعات", { auto: "user" }),
  area("notes", "Notes", "ملاحظات", { wide: true }),
];

export const RESOURCES: R[] = [
  /* ============ CRM ============ */
  {
    key: "customers", table: "customers", module: "crm", title: ["Customers", "العملاء"], singular: ["Customer", "عميل"],
    label: ["code", "name"], search: ["code", "name", "phone", "email", "city"], number: { field: "code", prefix: "CUS" }, detail: "generic", docs: true,
    fields: [
      txt("code", "Code", "الرمز", { ro: true, list: true, hide: true }),
      txt("name", "Name", "الاسم", { req: true, list: true }),
      S("type", "Type", "التصنيف", ["individual", "company", "institution"], { req: true, def: "individual", list: true, filter: true }),
      txt("contactPerson", "Contact person", "الشخص المسؤول"),
      tel("phone", "Phone", "الهاتف", { list: true }), eml("email", "Email", "البريد الإلكتروني", { list: true }),
      txt("city", "City", "المدينة", { list: true }), txt("country", "Country", "الدولة"),
      txt("address", "Address", "العنوان", { wide: true }), txt("taxNumber", "Tax number", "الرقم الضريبي"),
      S("source", "Source", "المصدر", ["website", "referral", "exhibition", "social", "walk_in", "other"]),
      userRef("assignedTo", "Account owner", "المسؤول عن العميل", { auto: "user" }),
      S("status", "Status", "الحالة", ["active", "inactive"], { def: "active", list: true, filter: true }),
      area("notes", "Notes", "ملاحظات", { wide: true }),
    ],
    related: [
      { resource: "projects", fk: "customerId", title: ["Projects", "المشاريع"] },
      { resource: "quotes", fk: "customerId", title: ["Quotes", "عروض الأسعار"] },
      { resource: "invoices", fk: "customerId", title: ["Invoices & purchases", "الفواتير والمشتريات"] },
      { resource: "interactions", fk: "customerId", title: ["Communication log", "سجل التواصل"] },
      { resource: "tickets", fk: "customerId", title: ["Complaints & support", "الشكاوى والدعم"] },
      { resource: "installed_systems", fk: "customerId", title: ["Installed systems", "الأنظمة المركّبة"] },
    ],
  },
  {
    key: "leads", table: "leads", module: "crm", title: ["Leads & pipeline", "العملاء المحتملون"], singular: ["Lead", "عميل محتمل"],
    label: ["name"], search: ["name", "company", "phone", "email"], detail: "generic", docs: true,
    fields: [
      txt("name", "Name", "الاسم", { req: true, list: true }), txt("company", "Company", "الشركة", { list: true }),
      tel("phone", "Phone", "الهاتف", { list: true }), eml("email", "Email", "البريد الإلكتروني"),
      S("stage", "Stage", "المرحلة", ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"], { def: "new", list: true, filter: true }),
      S("source", "Source", "المصدر", ["website", "referral", "exhibition", "social", "walk_in", "other"], { list: true }),
      S("projectType", "Project type", "نوع المشروع", ["residential", "commercial", "industrial", "agricultural", "solar_plant"]),
      mon("estimatedValue", "Estimated value", "القيمة المتوقعة", { list: true }), dt("expectedCloseDate", "Expected close", "تاريخ الإغلاق المتوقع", { list: true }),
      userRef("assignedTo", "Assigned to", "المسؤول", { auto: "user", list: true }),
      R_("customers", "customerId", "Converted customer", "العميل المحوّل", { ro: true }),
      txt("lostReason", "Lost reason", "سبب الخسارة"), area("notes", "Notes", "ملاحظات", { wide: true }),
    ],
    related: [{ resource: "interactions", fk: "leadId", title: ["Communication log", "سجل التواصل"] }],
  },
  {
    key: "interactions", table: "interactions", module: "crm", title: ["Communications & meetings", "التواصل والاجتماعات"], singular: ["Interaction", "تواصل"],
    label: ["subject"], search: ["subject", "notes"], sort: "occurred_at", detail: "none",
    fields: [
      R_("customers", "customerId", "Customer", "العميل", { list: true }), R_("leads", "leadId", "Lead", "العميل المحتمل"),
      S("type", "Type", "النوع", ["call", "meeting", "email", "whatsapp", "sms", "visit", "other"], { def: "call", list: true, filter: true }),
      txt("subject", "Subject", "الموضوع", { req: true, list: true }), dtm("occurredAt", "Date & time", "التاريخ والوقت", { def: "now", list: true }),
      dt("nextFollowUp", "Next follow-up", "المتابعة القادمة", { list: true }), userRef("userId", "By", "بواسطة", { auto: "user", list: true }),
      area("notes", "Notes / minutes", "الملاحظات / محضر الاجتماع", { wide: true }),
    ],
  },
  {
    key: "tickets", table: "tickets", module: "crm", title: ["Complaints & after-sales", "الشكاوى وخدمة ما بعد البيع"], singular: ["Ticket", "تذكرة"],
    label: ["number", "subject"], search: ["number", "subject"], number: { field: "number", prefix: "TKT" }, detail: "generic", docs: true,
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }),
      R_("customers", "customerId", "Customer", "العميل", { req: true, list: true }), R_("projects", "projectId", "Project", "المشروع"),
      R_("installed_systems", "systemId", "System", "النظام"),
      S("kind", "Kind", "النوع", ["complaint", "support", "after_sales"], { def: "complaint", list: true, filter: true }),
      txt("subject", "Subject", "الموضوع", { req: true, list: true, wide: true }),
      S("priority", "Priority", "الأولوية", PRIORITY, { def: "medium", list: true, filter: true }),
      S("status", "Status", "الحالة", ["open", "in_progress", "resolved", "closed"], { def: "open", list: true, filter: true }),
      userRef("assignedTo", "Assigned to", "المسؤول", { list: true }),
      area("description", "Description", "الوصف", { wide: true }), area("resolution", "Resolution", "الحل", { wide: true }),
    ],
  },

  /* ============ SALES ============ */
  {
    key: "quotes", table: "quotes", module: "sales", title: ["Quotations", "عروض الأسعار"], singular: ["Quotation", "عرض سعر"],
    label: ["number"], search: ["number"], number: { field: "number", prefix: "QT" }, detail: "salesdoc", docs: true, perm: "sales",
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }),
      ...salesDocFields(["draft", "pending_approval", "approved", "sent", "accepted", "rejected", "expired", "converted"], "issueDate", "Issue date", "تاريخ الإصدار"),
      dt("validUntil", "Valid until", "صالح حتى", { list: true }), area("terms", "Terms & conditions", "الشروط والأحكام", { wide: true }),
      R_("leads", "leadId", "Lead", "العميل المحتمل"),
    ],
  },
  {
    key: "sales_orders", table: "sales_orders", module: "sales", title: ["Sales orders", "طلبات البيع"], singular: ["Sales order", "طلب بيع"],
    label: ["number"], search: ["number"], number: { field: "number", prefix: "SO" }, detail: "salesdoc", docs: true,
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }),
      ...salesDocFields(["draft", "confirmed", "in_progress", "completed", "cancelled"], "orderDate", "Order date", "تاريخ الطلب"),
      dt("deliveryDate", "Delivery date", "تاريخ التسليم", { list: true }), R_("quotes", "quoteId", "From quote", "من عرض السعر", { ro: true }),
    ],
  },
  {
    key: "invoices", table: "invoices", module: "sales", title: ["Invoices", "الفواتير"], singular: ["Invoice", "فاتورة"],
    label: ["number"], search: ["number"], number: { field: "number", prefix: "INV" }, detail: "salesdoc", docs: true,
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }),
      ...salesDocFields(["draft", "issued", "partial", "paid", "void"], "issueDate", "Issue date", "تاريخ الإصدار"),
      dt("dueDate", "Due date", "تاريخ الاستحقاق", { list: true }), mon("paidAmount", "Paid", "المدفوع", { ro: true, hide: true, list: true }),
      R_("sales_orders", "orderId", "From order", "من طلب البيع", { ro: true }),
    ],
    related: [{ resource: "payments", fk: "invoiceId", title: ["Payments", "المدفوعات"] }],
  },
  {
    key: "proforma_invoices", table: "proforma_invoices", module: "sales", title: ["Proforma invoices", "الفواتير المبدئية"], singular: ["Proforma invoice", "فاتورة مبدئية"],
    label: ["number"], search: ["number"], number: { field: "number", prefix: "PF" }, detail: "salesdoc", docs: true,
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }),
      ...salesDocFields(["draft", "issued", "void"], "issueDate", "Issue date", "تاريخ الإصدار"),
      dt("validUntil", "Valid until", "صالح حتى", { list: true }), area("terms", "Terms & conditions", "الشروط والأحكام", { wide: true }),
      R_("sales_orders", "orderId", "From order", "من طلب البيع", { ro: true }),
      R_("quotes", "quoteId", "From quote", "من عرض السعر", { ro: true }),
      R_("invoices", "invoiceId", "From invoice", "من الفاتورة", { ro: true }),
    ],
  },
  {
    key: "commissions", table: "commissions", module: "sales", title: ["Sales commissions", "عمولات المبيعات"], singular: ["Commission", "عمولة"],
    label: ["id"], search: [], detail: "generic", allow: { create: false, update: true, delete: false },
    fields: [
      userRef("userId", "Sales rep", "المندوب", { ro: true, list: true }), R_("invoices", "invoiceId", "Invoice", "الفاتورة", { ro: true, list: true }),
      mon("baseAmount", "Base amount", "المبلغ الأساسي", { ro: true, list: true }), nm("rate", "Rate %", "النسبة %", { ro: true, list: true }),
      mon("amount", "Commission", "العمولة", { list: true }), S("status", "Status", "الحالة", ["pending", "approved", "paid"], { def: "pending", list: true, filter: true }),
    ],
  },
  {
    key: "contracts", table: "contracts", module: "sales", title: ["Contracts", "العقود"], singular: ["Contract", "عقد"],
    label: ["number", "title"], search: ["number", "title"], number: { field: "number", prefix: "CT" }, detail: "generic", docs: true,
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }),
      S("type", "Type", "النوع", ["sale", "maintenance", "employment", "supplier"], { def: "sale", list: true, filter: true }),
      txt("title", "Title", "العنوان", { req: true, list: true, wide: true }),
      R_("customers", "customerId", "Customer", "العميل", { list: true }), R_("suppliers", "supplierId", "Supplier", "المورد"),
      R_("employees", "employeeId", "Employee", "الموظف"), R_("projects", "projectId", "Project", "المشروع"),
      dt("startDate", "Start", "البداية", { list: true }), dt("endDate", "End", "النهاية", { list: true }), mon("value", "Value", "القيمة", { list: true }),
      S("status", "Status", "الحالة", ["draft", "active", "expired", "terminated"], { def: "draft", list: true, filter: true }),
      bool("autoRenew", "Auto-renew", "تجديد تلقائي"), area("notes", "Notes", "ملاحظات", { wide: true }),
    ],
  },

  /* ============ PROJECTS ============ */
  {
    key: "projects", table: "projects", module: "projects", title: ["Solar projects", "المشاريع الشمسية"], singular: ["Project", "مشروع"],
    label: ["code", "name"], search: ["code", "name", "city", "address"], number: { field: "code", prefix: "PRJ" }, detail: "project", docs: true,
    fields: [
      txt("code", "Code", "الرمز", { ro: true, hide: true, list: true }), txt("name", "Project name", "اسم المشروع", { req: true, list: true }),
      R_("customers", "customerId", "Customer", "العميل", { req: true, list: true }),
      S("type", "Type", "النوع", ["residential", "commercial", "industrial", "agricultural", "solar_plant"], { req: true, def: "residential", list: true, filter: true }),
      S("systemType", "System type", "نوع النظام", ["on_grid", "off_grid", "hybrid"], { def: "on_grid", filter: true }),
      S("status", "Status", "الحالة", ["planning", "design", "procurement", "installation", "testing", "delivered", "on_hold", "cancelled"], { def: "planning", list: true, filter: true }),
      txt("address", "Site address", "عنوان الموقع", { wide: true }), txt("city", "City", "المدينة", { list: true }),
      nm("latitude", "Latitude", "خط العرض"), nm("longitude", "Longitude", "خط الطول"),
      nm("capacityKw", "Capacity (kWp)", "القدرة (kWp)", { list: true }), nm("dailyConsumptionKwh", "Daily consumption (kWh)", "الاستهلاك اليومي (kWh)"),
      nm("peakSunHours", "Peak sun hours", "ساعات الذروة الشمسية", { def: 5.5 }), nm("systemEfficiency", "System efficiency (0-1)", "كفاءة النظام (0-1)", { def: 0.78 }),
      nm("autonomyDays", "Battery autonomy (days)", "أيام الاستقلالية للبطاريات", { def: 1 }),
      mon("contractValue", "Contract value", "قيمة العقد", { list: true }), mon("estimatedCost", "Estimated cost", "التكلفة التقديرية"),
      dt("startDate", "Start date", "تاريخ البدء"), dt("endDate", "Planned end", "تاريخ الانتهاء المخطط", { list: true }),
      dt("actualEndDate", "Actual end", "تاريخ الانتهاء الفعلي", { ro: true, hide: true }),
      nm("progress", "Progress %", "نسبة الإنجاز %", { list: true, min: 0, max: 100, def: 0 }),
      userRef("managerId", "Project manager", "مدير المشروع", { list: true }), userRef("engineerId", "Solar engineer", "المهندس المسؤول"),
      area("description", "Description", "الوصف", { wide: true }),
    ],
    related: [
      { resource: "tasks", fk: "projectId", title: ["Tasks", "المهام"] },
      { resource: "field_visits", fk: "projectId", title: ["Field visits", "الزيارات الميدانية"] },
    ],
  },
  { key: "project_loads", table: "project_loads", module: "projects", title: ["Electrical loads", "الأحمال الكهربائية"], singular: ["Load", "حمل"], hiddenNav: true, detail: "none",
    label: ["name"], search: ["name"], sort: "id",
    fields: [R_("projects", "projectId", "Project", "المشروع", { req: true, hide: true }), txt("name", "Load", "الحمل", { req: true, list: true }),
      nm("watts", "Watts", "الواط", { req: true, list: true }), nm("quantity", "Qty", "العدد", { def: 1, list: true }),
      nm("hoursPerDay", "Hours/day", "ساعات التشغيل/يوم", { req: true, list: true }), nm("surgeFactor", "Surge factor", "معامل الإقلاع", { def: 1 })] },
  { key: "project_bom", table: "project_bom", module: "projects", title: ["Bill of materials", "قائمة المواد"], singular: ["BOM line", "بند"], hiddenNav: true, detail: "none",
    label: ["id"], search: [], sort: "id",
    fields: [R_("projects", "projectId", "Project", "المشروع", { req: true, hide: true }), R_("products", "productId", "Product", "المنتج", { req: true, list: true }),
      nm("quantity", "Qty", "الكمية", { req: true, list: true }), mon("unitCost", "Unit cost", "تكلفة الوحدة", { list: true }), mon("unitPrice", "Unit price", "سعر الوحدة", { list: true }),
      nm("issuedQty", "Issued", "المصروف", { ro: true, hide: true, list: true }), txt("notes", "Notes", "ملاحظات")] },
  { key: "project_team", table: "project_team", module: "projects", title: ["Project team", "فريق المشروع"], singular: ["Member", "عضو"], hiddenNav: true, detail: "none",
    label: ["id"], search: [], sort: "id",
    fields: [R_("projects", "projectId", "Project", "المشروع", { req: true, hide: true }), userRef("userId", "Member", "العضو", { req: true, list: true }),
      S("role", "Role", "الدور", ["technician", "solar_engineer", "supervisor", "electrician"], { def: "technician", list: true })] },
  {
    key: "tasks", table: "tasks", module: "projects", title: ["Tasks & schedule", "المهام والجدول الزمني"], singular: ["Task", "مهمة"],
    label: ["title"], search: ["title"], sort: "due_date", detail: "none",
    fields: [
      txt("title", "Title", "العنوان", { req: true, list: true, wide: true }), R_("projects", "projectId", "Project", "المشروع", { list: true }),
      S("phase", "Phase", "المرحلة", ["survey", "design", "procurement", "installation", "testing", "handover"], { list: true, filter: true }),
      userRef("assigneeId", "Assignee", "المسؤول", { list: true }), dt("startDate", "Start", "البداية"), dt("dueDate", "Due", "الاستحقاق", { list: true }),
      nm("progress", "Progress %", "الإنجاز %", { def: 0, min: 0, max: 100, list: true }), S("priority", "Priority", "الأولوية", PRIORITY, { def: "medium", list: true, filter: true }),
      S("status", "Status", "الحالة", ["todo", "in_progress", "blocked", "done"], { def: "todo", list: true, filter: true }),
      userRef("createdBy", "Created by", "أنشأها", { auto: "user", hide: true }), area("description", "Description", "الوصف", { wide: true }),
    ],
  },

  /* ============ INVENTORY ============ */
  {
    key: "products", table: "products", module: "inventory", title: ["Products & equipment", "المنتجات والمعدات"], singular: ["Product", "منتج"],
    label: ["sku", "name"], search: ["sku", "name", "brand", "model"], detail: "generic", docs: true,
    fields: [
      txt("sku", "SKU", "رمز الصنف", { req: true, list: true }), txt("name", "Name", "الاسم", { req: true, list: true }),
      S("category", "Category", "الفئة", ["panel", "inverter", "battery", "controller", "cable", "structure", "protection", "accessory", "spare", "service"], { req: true, list: true, filter: true }),
      txt("brand", "Brand", "العلامة التجارية", { list: true }), txt("model", "Model", "الموديل"),
      S("unit", "Unit", "الوحدة", ["pcs", "m", "set", "kg", "box", "roll"], { def: "pcs" }),
      mon("costPrice", "Cost (avg.)", "التكلفة (متوسط)", { list: true }), mon("salePrice", "Sale price", "سعر البيع", { list: true }),
      nm("reorderLevel", "Reorder level", "حد إعادة الطلب", { list: true }), bool("trackSerial", "Track serial numbers", "تتبع الأرقام التسلسلية"),
      nm("warrantyMonths", "Warranty (months)", "الضمان (شهر)"),
      nm("powerW", "Power (W)", "القدرة (واط)"), nm("capacityKwh", "Capacity (kWh)", "السعة (kWh)"), nm("voltageV", "Voltage (V)", "الجهد (V)"),
      bool("isActive", "Active", "نشط", { def: true }), area("description", "Specifications / notes", "المواصفات / ملاحظات", { wide: true }),
    ],
    related: [
      { resource: "stock_movements", fk: "productId", title: ["Stock movements", "حركات المخزون"] },
      { resource: "serial_numbers", fk: "productId", title: ["Serial numbers", "الأرقام التسلسلية"] },
    ],
  },
  { key: "warehouses", table: "warehouses", module: "inventory", title: ["Warehouses", "المستودعات"], singular: ["Warehouse", "مستودع"], label: ["code", "name"], search: ["code", "name"], detail: "none",
    fields: [txt("code", "Code", "الرمز", { req: true, list: true }), txt("name", "Name", "الاسم", { req: true, list: true }), txt("location", "Location", "الموقع", { list: true }),
      userRef("managerId", "Manager", "أمين المستودع", { list: true }), bool("isActive", "Active", "نشط", { def: true, list: true })] },
  { key: "stock_movements", table: "stock_movements", module: "inventory", title: ["Stock movements", "حركات المخزون"], singular: ["Movement", "حركة"], label: ["id"], search: ["note"], detail: "none",
    allow: { create: false, update: false, delete: false },
    fields: [R_("products", "productId", "Product", "المنتج", { list: true }), R_("warehouses", "warehouseId", "Warehouse", "المستودع", { list: true }),
      S("type", "Type", "النوع", ["receipt", "issue", "transfer_in", "transfer_out", "adjustment", "return"], { list: true, filter: true }),
      nm("quantity", "Qty (±)", "الكمية (±)", { list: true }), mon("unitCost", "Unit cost", "التكلفة", { list: true }), R_("projects", "projectId", "Project", "المشروع", { list: true }),
      txt("refType", "Ref type", "نوع المرجع"), nm("refId", "Ref id", "رقم المرجع"), txt("note", "Note", "ملاحظة", { list: true }), userRef("userId", "By", "بواسطة", { list: true })] },
  { key: "serial_numbers", table: "serial_numbers", module: "inventory", title: ["Serial numbers", "الأرقام التسلسلية"], singular: ["Serial", "رقم تسلسلي"], label: ["serial"], search: ["serial"], detail: "none",
    fields: [R_("products", "productId", "Product", "المنتج", { req: true, list: true }), txt("serial", "Serial number", "الرقم التسلسلي", { req: true, list: true }),
      R_("warehouses", "warehouseId", "Warehouse", "المستودع", { list: true }),
      S("status", "Status", "الحالة", ["in_stock", "sold", "installed", "returned", "defective"], { def: "in_stock", list: true, filter: true }),
      R_("projects", "projectId", "Project", "المشروع", { list: true }), R_("customers", "customerId", "Customer", "العميل"), R_("installed_systems", "systemId", "System", "النظام"),
      dt("warrantyStart", "Warranty start", "بداية الضمان"), dt("warrantyEnd", "Warranty end", "نهاية الضمان", { list: true })] },
  { key: "stock_counts", table: "stock_counts", module: "inventory", title: ["Stock counts", "الجرد"], singular: ["Count", "جرد"], label: ["number"], search: ["number"], detail: "none",
    allow: { create: false, update: false, delete: false }, number: { field: "number", prefix: "CNT" },
    fields: [txt("number", "Number", "الرقم", { list: true }), R_("warehouses", "warehouseId", "Warehouse", "المستودع", { list: true }), dt("countDate", "Date", "التاريخ", { list: true }),
      S("status", "Status", "الحالة", ["draft", "completed"], { list: true }), txt("notes", "Notes", "ملاحظات")] },

  /* ============ PROCUREMENT ============ */
  {
    key: "suppliers", table: "suppliers", module: "procurement", title: ["Suppliers", "الموردون"], singular: ["Supplier", "مورد"],
    label: ["code", "name"], search: ["code", "name", "phone", "email"], number: { field: "code", prefix: "SUP" }, detail: "generic", docs: true,
    fields: [
      txt("code", "Code", "الرمز", { ro: true, hide: true, list: true }), txt("name", "Name", "الاسم", { req: true, list: true }), txt("category", "Category", "الفئة", { list: true }),
      txt("contactPerson", "Contact person", "الشخص المسؤول"), tel("phone", "Phone", "الهاتف", { list: true }), eml("email", "Email", "البريد الإلكتروني"),
      txt("address", "Address", "العنوان", { wide: true }), txt("city", "City", "المدينة"), txt("country", "Country", "الدولة"), txt("taxNumber", "Tax number", "الرقم الضريبي"),
      nm("paymentTermsDays", "Payment terms (days)", "مدة السداد (يوم)", { def: 30 }), nm("rating", "Rating (auto)", "التقييم (تلقائي)", { ro: true, hide: true, list: true }),
      S("status", "Status", "الحالة", ["active", "inactive"], { def: "active", list: true, filter: true }), area("notes", "Notes", "ملاحظات", { wide: true }),
    ],
    related: [
      { resource: "purchase_orders", fk: "supplierId", title: ["Purchase orders", "أوامر الشراء"] },
      { resource: "supplier_invoices", fk: "supplierId", title: ["Supplier invoices", "فواتير المورد"] },
      { resource: "supplier_evaluations", fk: "supplierId", title: ["Evaluations", "التقييمات"] },
    ],
  },
  {
    key: "purchase_requests", table: "purchase_requests", module: "procurement", title: ["Purchase requests", "طلبات الشراء"], singular: ["Purchase request", "طلب شراء"],
    label: ["number"], search: ["number"], number: { field: "number", prefix: "PR" }, detail: "purchasedoc", docs: true,
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }), R_("projects", "projectId", "Project", "المشروع", { list: true }),
      userRef("requestedBy", "Requested by", "مقدم الطلب", { auto: "user", list: true }),
      S("status", "Status", "الحالة", ["draft", "pending_approval", "approved", "rejected", "ordered", "cancelled"], { def: "draft", ro: true, list: true, filter: true }),
      S("priority", "Priority", "الأولوية", PRIORITY, { def: "medium", list: true }), dt("neededBy", "Needed by", "مطلوب قبل", { list: true }),
      mon("total", "Estimated total", "الإجمالي التقديري", { ro: true, hide: true, list: true }), area("notes", "Notes", "ملاحظات", { wide: true }),
    ],
    related: [{ resource: "supplier_quotes", fk: "requestId", title: ["Supplier quotes", "عروض الموردين"] }],
  },
  {
    key: "supplier_quotes", table: "supplier_quotes", module: "procurement", title: ["Supplier quotations", "عروض أسعار الموردين"], singular: ["Supplier quote", "عرض مورد"],
    label: ["number"], search: ["number"], number: { field: "number", prefix: "SQ" }, detail: "purchasedoc", docs: true,
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }), R_("purchase_requests", "requestId", "Purchase request", "طلب الشراء", { list: true }),
      R_("suppliers", "supplierId", "Supplier", "المورد", { req: true, list: true }), S("status", "Status", "الحالة", ["received", "selected", "rejected"], { def: "received", list: true, filter: true }),
      dt("quoteDate", "Quote date", "تاريخ العرض", { req: true, def: "today", list: true }), dt("validUntil", "Valid until", "صالح حتى"),
      nm("deliveryDays", "Delivery (days)", "مدة التوريد (يوم)", { list: true }), mon("total", "Total", "الإجمالي", { ro: true, hide: true, list: true }), area("notes", "Notes", "ملاحظات", { wide: true }),
    ],
  },
  {
    key: "purchase_orders", table: "purchase_orders", module: "procurement", title: ["Purchase orders", "أوامر الشراء"], singular: ["Purchase order", "أمر شراء"],
    label: ["number"], search: ["number", "tracking_no"], number: { field: "number", prefix: "PO" }, detail: "purchasedoc", docs: true,
    fields: [
      txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }), R_("suppliers", "supplierId", "Supplier", "المورد", { req: true, list: true }),
      R_("purchase_requests", "requestId", "Purchase request", "طلب الشراء"), R_("projects", "projectId", "Project", "المشروع"),
      R_("warehouses", "warehouseId", "Receiving warehouse", "مستودع الاستلام"),
      S("status", "Status", "الحالة", ["draft", "pending_approval", "approved", "sent", "partial", "received", "cancelled", "rejected"], { def: "draft", ro: true, list: true, filter: true }),
      dt("orderDate", "Order date", "تاريخ الأمر", { req: true, def: "today", list: true }), dt("expectedDate", "Expected delivery", "التسليم المتوقع", { list: true }),
      S("shippingStatus", "Shipping", "حالة الشحن", ["pending", "shipped", "in_transit", "customs", "delivered"], { def: "pending", list: true, filter: true }),
      txt("carrier", "Carrier", "شركة الشحن"), txt("trackingNo", "Tracking no.", "رقم التتبع"), taxRate,
      mon("subtotal", "Subtotal", "المجموع", { ro: true, hide: true }), mon("taxAmount", "Tax amount", "قيمة الضريبة", { ro: true, hide: true }),
      mon("total", "Total", "الإجمالي", { ro: true, hide: true, list: true }), area("notes", "Notes", "ملاحظات", { wide: true }),
      userRef("createdBy", "Created by", "أنشأه", { auto: "user", hide: true }),
    ],
    related: [{ resource: "goods_receipts", fk: "orderId", title: ["Goods receipts", "استلام البضائع"] }, { resource: "supplier_invoices", fk: "orderId", title: ["Supplier invoices", "فواتير المورد"] }],
  },
  { key: "goods_receipts", table: "goods_receipts", module: "procurement", title: ["Goods receipts", "استلام البضائع"], singular: ["Receipt", "إيصال استلام"], label: ["number"], search: ["number"], detail: "none",
    allow: { create: false, update: false, delete: false }, number: { field: "number", prefix: "GRN" },
    fields: [txt("number", "Number", "الرقم", { list: true }), R_("purchase_orders", "orderId", "Purchase order", "أمر الشراء", { list: true }), R_("warehouses", "warehouseId", "Warehouse", "المستودع", { list: true }),
      dt("receiptDate", "Date", "التاريخ", { list: true }), userRef("receivedBy", "Received by", "استلمها", { list: true }), txt("notes", "Notes", "ملاحظات")] },
  {
    key: "supplier_invoices", table: "supplier_invoices", module: "procurement", title: ["Supplier invoices", "فواتير الموردين"], singular: ["Supplier invoice", "فاتورة مورد"],
    label: ["number"], search: ["number", "supplier_ref"], number: { field: "number", prefix: "SINV" }, detail: "generic", docs: true,
    fields: [
      txt("number", "Internal no.", "الرقم الداخلي", { ro: true, hide: true, list: true }), txt("supplierRef", "Supplier invoice no.", "رقم فاتورة المورد", { list: true }),
      R_("suppliers", "supplierId", "Supplier", "المورد", { req: true, list: true }), R_("purchase_orders", "orderId", "Purchase order", "أمر الشراء"), R_("projects", "projectId", "Project", "المشروع"),
      S("kind", "Kind", "النوع", ["goods", "service"], { def: "goods" }), R_("accounts", "expenseAccountId", "Expense account (services)", "حساب المصروف (للخدمات)"),
      S("status", "Status", "الحالة", ["draft", "posted", "partial", "paid", "void"], { def: "draft", ro: true, list: true, filter: true }),
      dt("issueDate", "Issue date", "تاريخ الفاتورة", { req: true, def: "today", list: true }), dt("dueDate", "Due date", "تاريخ الاستحقاق", { list: true }),
      mon("subtotal", "Subtotal", "المجموع قبل الضريبة", { req: true }), mon("taxAmount", "Tax", "الضريبة"), mon("total", "Total", "الإجمالي", { ro: true, hide: true, list: true }),
      mon("paidAmount", "Paid", "المدفوع", { ro: true, hide: true, list: true }), area("notes", "Notes", "ملاحظات", { wide: true }),
    ],
    related: [{ resource: "payments", fk: "supplierInvoiceId", title: ["Payments", "المدفوعات"] }],
  },
  { key: "supplier_evaluations", table: "supplier_evaluations", module: "procurement", title: ["Supplier evaluations", "تقييم الموردين"], singular: ["Evaluation", "تقييم"], label: ["id"], search: ["comment"], detail: "none",
    fields: [R_("suppliers", "supplierId", "Supplier", "المورد", { req: true, list: true }), R_("purchase_orders", "orderId", "Purchase order", "أمر الشراء", { list: true }),
      nm("quality", "Quality (1-5)", "الجودة (1-5)", { def: 3, min: 1, max: 5, list: true }), nm("delivery", "Delivery (1-5)", "الالتزام بالتسليم (1-5)", { def: 3, min: 1, max: 5, list: true }),
      nm("price", "Price (1-5)", "السعر (1-5)", { def: 3, min: 1, max: 5, list: true }), userRef("evaluatedBy", "By", "بواسطة", { auto: "user", list: true }), area("comment", "Comment", "تعليق", { wide: true })] },

  /* ============ FINANCE ============ */
  { key: "accounts", table: "accounts", module: "finance", title: ["Chart of accounts", "شجرة الحسابات"], singular: ["Account", "حساب"], label: ["code", "name"], search: ["code", "name", "name_ar"], sort: "code", detail: "none",
    fields: [txt("code", "Code", "الرمز", { req: true, list: true }), txt("name", "Name (EN)", "الاسم (إنجليزي)", { req: true, list: true }), txt("nameAr", "Name (AR)", "الاسم (عربي)", { req: true, list: true }),
      S("type", "Type", "النوع", ["asset", "liability", "equity", "revenue", "expense"], { req: true, list: true, filter: true }),
      S("subtype", "Subtype", "النوع الفرعي", ["cash", "bank"], { list: true }), R_("accounts", "parentId", "Parent", "الحساب الأب"), bool("isActive", "Active", "نشط", { def: true, list: true })] },
  { key: "cost_centers", table: "cost_centers", module: "finance", title: ["Cost centers", "مراكز التكلفة"], singular: ["Cost center", "مركز تكلفة"], label: ["code", "name"], search: ["code", "name"], detail: "none",
    fields: [txt("code", "Code", "الرمز", { req: true, list: true }), txt("name", "Name", "الاسم", { req: true, list: true }), R_("projects", "projectId", "Project", "المشروع", { list: true }), bool("isActive", "Active", "نشط", { def: true, list: true })] },
  {
    key: "expenses", table: "expenses", module: "finance", title: ["Expenses", "المصروفات"], singular: ["Expense", "مصروف"], label: ["number"], search: ["number", "description"], number: { field: "number", prefix: "EXP" }, detail: "generic", docs: true,
    fields: [txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }), dt("expenseDate", "Date", "التاريخ", { req: true, def: "today", list: true }),
      R_("accounts", "accountId", "Expense account", "حساب المصروف", { req: true, list: true }), txt("description", "Description", "الوصف", { req: true, list: true, wide: true }),
      mon("amount", "Amount (excl. tax)", "المبلغ (بدون ضريبة)", { req: true, list: true }), mon("taxAmount", "Tax", "الضريبة"),
      R_("accounts", "paidFromAccountId", "Paid from (cash/bank)", "مدفوع من (صندوق/بنك)", { req: true }), R_("suppliers", "supplierId", "Supplier", "المورد"),
      R_("projects", "projectId", "Project", "المشروع", { list: true }), R_("cost_centers", "costCenterId", "Cost center", "مركز التكلفة"),
      S("status", "Status", "الحالة", ["draft", "pending_approval", "approved", "paid", "rejected"], { def: "draft", ro: true, list: true, filter: true }),
      userRef("createdBy", "Created by", "أنشأه", { auto: "user", hide: true })],
  },
  { key: "payments", table: "payments", module: "finance", title: ["Payments & receipts", "المقبوضات والمدفوعات"], singular: ["Payment", "دفعة"], label: ["number"], search: ["number", "reference"], detail: "none",
    allow: { create: false, update: false, delete: false }, number: { field: "number", prefix: "PAY" },
    fields: [txt("number", "Number", "الرقم", { list: true }), S("direction", "Direction", "الاتجاه", ["in", "out"], { list: true, filter: true }),
      R_("customers", "customerId", "Customer", "العميل", { list: true }), R_("suppliers", "supplierId", "Supplier", "المورد", { list: true }),
      R_("invoices", "invoiceId", "Invoice", "الفاتورة", { list: true }), R_("supplier_invoices", "supplierInvoiceId", "Supplier invoice", "فاتورة المورد"),
      R_("accounts", "accountId", "Cash / bank account", "حساب الصندوق/البنك", { list: true }), mon("amount", "Amount", "المبلغ", { list: true }),
      S("method", "Method", "الطريقة", ["cash", "bank_transfer", "cheque", "card", "other"], { list: true }), dt("paymentDate", "Date", "التاريخ", { list: true }),
      txt("reference", "Reference", "المرجع"), S("status", "Status", "الحالة", ["posted", "void"], { list: true, filter: true })] },

  /* ============ HR ============ */
  { key: "departments", table: "departments", module: "hr", title: ["Departments", "الأقسام"], singular: ["Department", "قسم"], label: ["name"], search: ["name"], detail: "none",
    fields: [txt("name", "Name", "الاسم", { req: true, list: true }), txt("description", "Description", "الوصف", { list: true, wide: true })] },
  { key: "positions", table: "positions", module: "hr", title: ["Job positions", "الوظائف"], singular: ["Position", "وظيفة"], label: ["title"], search: ["title"], detail: "none",
    fields: [txt("title", "Title", "المسمى الوظيفي", { req: true, list: true }), R_("departments", "departmentId", "Department", "القسم", { list: true }),
      mon("baseSalary", "Base salary", "الراتب الأساسي", { list: true }), area("responsibilities", "Responsibilities", "المهام والمسؤوليات", { wide: true })] },
  {
    key: "employees", table: "employees", module: "hr", title: ["Employees", "الموظفون"], singular: ["Employee", "موظف"], label: ["code", "name"], search: ["code", "name", "phone", "email"],
    number: { field: "code", prefix: "EMP" }, detail: "generic", docs: true,
    fields: [txt("code", "Code", "الرمز", { ro: true, hide: true, list: true }), txt("name", "Full name", "الاسم الكامل", { req: true, list: true }),
      userRef("userId", "System user", "مستخدم النظام"), R_("departments", "departmentId", "Department", "القسم", { list: true, filter: true }), R_("positions", "positionId", "Position", "الوظيفة", { list: true }),
      tel("phone", "Phone", "الهاتف", { list: true }), eml("email", "Email", "البريد الإلكتروني"),
      txt("nationalId", "National ID (encrypted)", "رقم الهوية (مشفّر)", { enc: true }), txt("bankAccount", "Bank account / IBAN (encrypted)", "الحساب البنكي (مشفّر)", { enc: true }),
      dt("hireDate", "Hire date", "تاريخ التعيين", { list: true }), S("status", "Status", "الحالة", ["active", "on_leave", "terminated"], { def: "active", list: true, filter: true }),
      S("employmentType", "Employment type", "نوع التوظيف", ["full_time", "part_time", "contractor"], { def: "full_time" }),
      mon("baseSalary", "Base salary", "الراتب الأساسي"), mon("allowances", "Allowances", "البدلات"), mon("hourlyRate", "Hourly rate", "أجر الساعة"),
      txt("address", "Address", "العنوان", { wide: true }), txt("emergencyContact", "Emergency contact", "جهة اتصال الطوارئ"), area("notes", "Notes", "ملاحظات", { wide: true })],
    related: [
      { resource: "attendance", fk: "employeeId", title: ["Attendance", "الحضور"] }, { resource: "leave_requests", fk: "employeeId", title: ["Leaves", "الإجازات"] },
      { resource: "performance_reviews", fk: "employeeId", title: ["Performance reviews", "تقييمات الأداء"] }, { resource: "trainings", fk: "employeeId", title: ["Training & certificates", "التدريب والشهادات"] },
      { resource: "employee_adjustments", fk: "employeeId", title: ["Bonuses & deductions", "المكافآت والخصومات"] }, { resource: "contracts", fk: "employeeId", title: ["Contracts", "العقود"] },
    ],
  },
  { key: "attendance", table: "attendance", module: "hr", title: ["Attendance", "الحضور والانصراف"], singular: ["Record", "سجل"], label: ["id"], search: [], sort: "work_date", detail: "none",
    fields: [R_("employees", "employeeId", "Employee", "الموظف", { req: true, list: true }), dt("workDate", "Date", "التاريخ", { req: true, def: "today", list: true }),
      tm("checkIn", "Check-in", "الحضور", { list: true }), tm("checkOut", "Check-out", "الانصراف", { list: true }),
      S("status", "Status", "الحالة", ["present", "late", "absent", "leave", "holiday"], { def: "present", list: true, filter: true }), txt("notes", "Notes", "ملاحظات")] },
  { key: "leave_requests", table: "leave_requests", module: "hr", title: ["Leave requests", "طلبات الإجازة"], singular: ["Leave", "إجازة"], label: ["id"], search: ["reason"], detail: "generic",
    fields: [R_("employees", "employeeId", "Employee", "الموظف", { req: true, list: true }), S("type", "Type", "النوع", ["annual", "sick", "unpaid", "emergency", "other"], { def: "annual", list: true, filter: true }),
      dt("startDate", "From", "من", { req: true, list: true }), dt("endDate", "To", "إلى", { req: true, list: true }), nm("days", "Days", "الأيام", { def: 1, list: true }),
      S("status", "Status", "الحالة", ["draft", "pending_approval", "approved", "rejected"], { def: "draft", ro: true, list: true, filter: true }), txt("reason", "Reason", "السبب", { wide: true })] },
  { key: "payroll_runs", table: "payroll_runs", module: "hr", title: ["Payroll", "الرواتب"], singular: ["Payroll run", "مسير رواتب"], label: ["period"], search: ["period"], detail: "none", hiddenNav: true,
    allow: { create: false, update: false, delete: false },
    fields: [txt("period", "Period", "الفترة", { list: true }), S("status", "Status", "الحالة", ["draft", "pending_approval", "approved", "paid"], { list: true }),
      mon("totalGross", "Gross", "الإجمالي", { list: true }), mon("totalDeductions", "Deductions", "الخصومات", { list: true }), mon("totalNet", "Net", "الصافي", { list: true })] },
  { key: "employee_adjustments", table: "employee_adjustments", module: "hr", title: ["Bonuses & deductions", "المكافآت والخصومات"], singular: ["Adjustment", "تسوية"], label: ["id"], search: ["reason"], detail: "none",
    fields: [R_("employees", "employeeId", "Employee", "الموظف", { req: true, list: true }), S("type", "Type", "النوع", ["bonus", "deduction", "advance"], { def: "bonus", list: true, filter: true }),
      mon("amount", "Amount", "المبلغ", { req: true, list: true }), txt("period", "Payroll period (YYYY-MM)", "فترة الراتب (YYYY-MM)", { req: true, list: true }),
      S("status", "Status", "الحالة", ["pending", "applied"], { def: "pending", ro: true, list: true }), txt("reason", "Reason", "السبب", { wide: true })] },
  { key: "performance_reviews", table: "performance_reviews", module: "hr", title: ["Performance reviews", "تقييم الأداء"], singular: ["Review", "تقييم"], label: ["id"], search: ["period"], detail: "none",
    fields: [R_("employees", "employeeId", "Employee", "الموظف", { req: true, list: true }), txt("period", "Period", "الفترة", { req: true, list: true }), nm("score", "Score (0-100)", "الدرجة (0-100)", { min: 0, max: 100, list: true }),
      userRef("reviewerId", "Reviewer", "المقيّم", { auto: "user", list: true }), area("strengths", "Strengths", "نقاط القوة", { wide: true }), area("improvements", "Areas to improve", "نقاط التحسين", { wide: true })] },
  { key: "trainings", table: "trainings", module: "hr", title: ["Training & certificates", "التدريب والشهادات"], singular: ["Record", "سجل"], label: ["title"], search: ["title", "issuer"], detail: "none",
    fields: [R_("employees", "employeeId", "Employee", "الموظف", { req: true, list: true }), S("kind", "Kind", "النوع", ["training", "certificate"], { def: "training", list: true, filter: true }),
      txt("title", "Title", "العنوان", { req: true, list: true }), txt("issuer", "Issuer", "الجهة", { list: true }), dt("issueDate", "Issued", "تاريخ الإصدار", { list: true }), dt("expiryDate", "Expires", "تاريخ الانتهاء", { list: true }), area("notes", "Notes", "ملاحظات", { wide: true })] },

  /* ============ FIELD ============ */
  { key: "field_visits", table: "field_visits", module: "field", title: ["Field visits & jobs", "الزيارات والمهام الميدانية"], singular: ["Visit", "زيارة"], label: ["number"], search: ["number", "address"],
    number: { field: "number", prefix: "FV" }, sort: "scheduled_at", detail: "visit", docs: true,
    fields: [txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }),
      S("kind", "Kind", "النوع", ["survey", "installation", "inspection", "testing", "maintenance", "delivery"], { def: "installation", list: true, filter: true }),
      R_("projects", "projectId", "Project", "المشروع", { list: true }), R_("customers", "customerId", "Customer", "العميل"), R_("maintenance_requests", "maintenanceRequestId", "Maintenance request", "طلب الصيانة"),
      userRef("teamLeadId", "Team lead", "قائد الفريق", { list: true }), f("ids")("memberIds", "Team members", "أعضاء الفريق", { ref: "users", wide: true }),
      dtm("scheduledAt", "Scheduled at", "الموعد", { req: true, def: "now", list: true }), txt("address", "Site address", "عنوان الموقع", { wide: true, list: true }),
      nm("latitude", "Latitude", "خط العرض"), nm("longitude", "Longitude", "خط الطول"),
      S("status", "Status", "الحالة", ["scheduled", "in_progress", "completed", "cancelled"], { def: "scheduled", list: true, filter: true }),
      nm("hoursWorked", "Hours worked", "ساعات العمل"), userRef("createdBy", "Created by", "أنشأها", { auto: "user", hide: true })],
  },

  /* ============ MAINTENANCE ============ */
  { key: "installed_systems", table: "installed_systems", module: "maintenance", title: ["Installed systems", "الأنظمة المركّبة"], singular: ["System", "نظام"], label: ["code", "name"], search: ["code", "name"],
    number: { field: "code", prefix: "SYS" }, detail: "generic", docs: true,
    fields: [txt("code", "Code", "الرمز", { ro: true, hide: true, list: true }), txt("name", "Name", "الاسم", { req: true, list: true }), R_("customers", "customerId", "Customer", "العميل", { req: true, list: true }),
      R_("projects", "projectId", "Project", "المشروع", { list: true }), txt("address", "Address", "العنوان", { wide: true }), nm("capacityKw", "Capacity (kWp)", "القدرة (kWp)", { list: true }),
      dt("installDate", "Install date", "تاريخ التركيب", { list: true }), S("status", "Status", "الحالة", ["active", "inactive"], { def: "active", list: true, filter: true }), area("notes", "Notes", "ملاحظات", { wide: true })],
    related: [
      { resource: "maintenance_requests", fk: "systemId", title: ["Maintenance history", "سجل الصيانة"] }, { resource: "warranties", fk: "systemId", title: ["Warranties & equipment life", "الضمانات وعمر الأجهزة"] },
      { resource: "maintenance_schedules", fk: "systemId", title: ["Preventive schedule", "جدول الصيانة الدورية"] }, { resource: "serial_numbers", fk: "systemId", title: ["Equipment serials", "أرقام المعدات"] },
    ] },
  { key: "warranties", table: "warranties", module: "maintenance", title: ["Warranties & equipment life", "الضمانات وعمر الأجهزة"], singular: ["Warranty", "ضمان"], label: ["title"], search: ["title"], sort: "end_date", detail: "none",
    fields: [R_("installed_systems", "systemId", "System", "النظام", { req: true, list: true }), R_("products", "productId", "Product", "المنتج", { list: true }), R_("serial_numbers", "serialId", "Serial", "الرقم التسلسلي"),
      S("type", "Type", "النوع", ["product", "workmanship", "performance"], { def: "product", list: true }), txt("title", "Title", "العنوان", { req: true, list: true }),
      dt("startDate", "Start", "البداية", { req: true, def: "today", list: true }), dt("endDate", "End", "النهاية", { req: true, list: true }),
      nm("expectedLifeYears", "Expected life (years)", "العمر المتوقع (سنة)", { list: true }), txt("provider", "Provider", "الجهة الضامنة"), area("notes", "Notes", "ملاحظات", { wide: true })] },
  { key: "maintenance_requests", table: "maintenance_requests", module: "maintenance", title: ["Maintenance requests", "طلبات الصيانة"], singular: ["Request", "طلب صيانة"], label: ["number"], search: ["number", "description"],
    number: { field: "number", prefix: "MR" }, detail: "generic", docs: true,
    fields: [txt("number", "Number", "الرقم", { ro: true, hide: true, list: true }), R_("installed_systems", "systemId", "System", "النظام", { req: true, list: true }), R_("customers", "customerId", "Customer", "العميل", { list: true }),
      S("kind", "Kind", "النوع", ["corrective", "preventive", "inspection"], { def: "corrective", list: true, filter: true }), S("priority", "Priority", "الأولوية", PRIORITY, { def: "medium", list: true, filter: true }),
      S("status", "Status", "الحالة", ["open", "assigned", "in_progress", "resolved", "closed"], { def: "open", list: true, filter: true }), userRef("assignedTo", "Technician", "الفني", { list: true }),
      dt("scheduledDate", "Scheduled", "الموعد", { list: true }), bool("warrantyCovered", "Covered by warranty", "مشمول بالضمان"), mon("laborCost", "Labor cost", "تكلفة العمالة"),
      area("description", "Fault / work description", "وصف العطل / العمل", { req: true, wide: true }), area("resolution", "Resolution", "الإجراء المتخذ", { wide: true })],
    related: [{ resource: "field_visits", fk: "maintenanceRequestId", title: ["Field visits", "الزيارات"] }, { resource: "stock_movements", fk: "refId", title: ["Spare parts used", "قطع الغيار المستخدمة"] }] },
  { key: "maintenance_schedules", table: "maintenance_schedules", module: "maintenance", title: ["Preventive schedules", "جداول الصيانة الدورية"], singular: ["Schedule", "جدول"], label: ["title"], search: ["title"], sort: "next_due_date", detail: "none",
    fields: [R_("installed_systems", "systemId", "System", "النظام", { req: true, list: true }), R_("contracts", "contractId", "Maintenance contract", "عقد الصيانة"), txt("title", "Title", "العنوان", { req: true, list: true }),
      nm("frequencyMonths", "Every (months)", "كل (شهر)", { req: true, def: 6, list: true }), dt("nextDueDate", "Next due", "الاستحقاق القادم", { req: true, list: true }), dt("lastDoneDate", "Last done", "آخر تنفيذ", { ro: true, list: true }),
      userRef("assignedTo", "Assigned to", "المسؤول", { list: true }), bool("isActive", "Active", "نشط", { def: true, list: true })] },

  /* ============ ADMIN ============ */
  { key: "users", table: "users", module: "admin", title: ["Users", "المستخدمون"], singular: ["User", "مستخدم"], label: ["name"], search: ["name", "email"], detail: "none", hiddenNav: true,
    allow: { create: false, update: false, delete: false },
    fields: [txt("name", "Name", "الاسم", { list: true }), eml("email", "Email", "البريد", { list: true }), txt("roleKey", "Role", "الدور", { list: true })] },
  { key: "audit_logs", table: "audit_logs", module: "admin", title: ["Audit log", "سجل التدقيق"], singular: ["Entry", "سجل"], label: ["id"], search: ["user_name", "entity", "summary", "action"], detail: "none",
    allow: { create: false, update: false, delete: false },
    fields: [txt("userName", "User", "المستخدم", { list: true }), S("action", "Action", "الإجراء", ["create", "update", "delete", "approve", "post", "login", "export"], { list: true, filter: true }), txt("entity", "Entity", "الكيان", { list: true }),
      txt("entityId", "ID", "المعرّف", { list: true }), txt("summary", "Summary", "الوصف", { list: true }), txt("ip", "IP", "العنوان")] },
  { key: "login_logs", table: "login_logs", module: "admin", title: ["Login history", "سجل تسجيل الدخول"], singular: ["Login", "دخول"], label: ["id"], search: ["email", "ip"], detail: "none",
    allow: { create: false, update: false, delete: false },
    fields: [txt("email", "Email", "البريد", { list: true }), bool("success", "Success", "ناجح", { list: true }), txt("reason", "Reason", "السبب", { list: true }), txt("ip", "IP", "العنوان", { list: true }), txt("userAgent", "Device", "الجهاز", { list: true })] },
  { key: "approval_flows", table: "approval_flows", module: "admin", title: ["Approval workflows", "مسارات الموافقات"], singular: ["Workflow", "مسار"], label: ["name"], search: ["name"], detail: "none", hiddenNav: true,
    fields: [txt("name", "Name", "الاسم", { req: true, list: true }), txt("entityType", "Entity", "الكيان", { req: true, list: true }), mon("minAmount", "Min amount", "الحد الأدنى للمبلغ", { list: true }), bool("isActive", "Active", "نشط", { def: true, list: true })] },
  { key: "message_outbox", table: "message_outbox", module: "admin", title: ["Message outbox", "صادر الرسائل"], singular: ["Message", "رسالة"], label: ["id"], search: ["recipient", "subject", "body"], detail: "none", allow: { create: false, update: false, delete: false },
    fields: [S("channel", "Channel", "القناة", ["whatsapp", "email", "sms"], { list: true, filter: true }), txt("recipient", "Recipient", "المستلم", { list: true }), txt("subject", "Subject", "الموضوع", { list: true }), txt("body", "Body", "النص", { list: true }),
      S("status", "Status", "الحالة", ["queued", "sent", "failed"], { list: true, filter: true })] },
];

export const RES: Record<string, R> = Object.fromEntries(RESOURCES.map((r) => [r.key, r]));
export const resPerm = (r: R, action: string) => `${r.perm ?? r.module}.${action}`;

import type { L2 } from "@/lib/i18n";

export interface NavItem { href: string; title: L2; perm: string; icon: string }
export interface NavGroup { key: string; title: L2; items: NavItem[] }

// Ordered by ERP priority (like cloud ERPs — Odoo/Zoho/Daftra):
// Overview → Sales (quick sale & invoices first, customers care) → Inventory →
// Procurement → Finance → Projects → Maintenance → HR → Fleet → Docs → Admin last.
export const NAV: NavGroup[] = [
  { key: "main", title: ["Overview", "نظرة عامة"], items: [
    { href: "/dashboard", title: ["Executive dashboard", "لوحة الإدارة"], perm: "dashboard.read", icon: "LayoutDashboard" },
    { href: "/approvals", title: ["Approvals", "الموافقات"], perm: "approvals.read", icon: "BadgeCheck" },
    { href: "/notifications", title: ["Notifications", "الإشعارات"], perm: "*any", icon: "Bell" },
    { href: "/messages", title: ["Internal messages", "الرسائل الداخلية"], perm: "*any", icon: "Mail" },
  ] },
  { key: "sales", title: ["Sales", "المبيعات"], items: [
    { href: "/quick-sale", title: ["Quick cash sale", "بيع سريع نقدي"], perm: "sales.create", icon: "Banknote" },
    { href: "/r/invoices", title: ["Invoices", "الفواتير"], perm: "sales.read", icon: "Receipt" },
    { href: "/r/proforma_invoices", title: ["Proforma invoices", "الفواتير المبدئية"], perm: "sales.read", icon: "ReceiptText" },
    { href: "/r/sales_orders", title: ["Sales orders", "طلبات البيع"], perm: "sales.read", icon: "ShoppingBag" },
    { href: "/r/quotes", title: ["Quotations", "عروض الأسعار"], perm: "sales.read", icon: "FileText" },
    { href: "/r/contracts", title: ["Contracts", "العقود"], perm: "sales.read", icon: "ScrollText" },
    { href: "/r/commissions", title: ["Commissions", "العمولات"], perm: "sales.read", icon: "BadgePercent" },
  ] },
  { key: "crm", title: ["Customers (CRM)", "العملاء"], items: [
    { href: "/r/customers", title: ["Customers", "العملاء"], perm: "crm.read", icon: "Users" },
    { href: "/crm/pipeline", title: ["Leads pipeline", "مسار العملاء المحتملين"], perm: "crm.read", icon: "SquareKanban" },
    { href: "/r/interactions", title: ["Communications", "التواصل والاجتماعات"], perm: "crm.read", icon: "MessagesSquare" },
    { href: "/r/tickets", title: ["Complaints & support", "الشكاوى والدعم"], perm: "crm.read", icon: "Headset" },
  ] },
  { key: "inventory", title: ["Inventory", "المخزون"], items: [
    { href: "/r/products", title: ["Products & equipment", "المنتجات والمعدات"], perm: "inventory.read", icon: "Package" },
    { href: "/inventory/balances", title: ["Stock balances", "أرصدة المخزون"], perm: "inventory.read", icon: "Boxes" },
    { href: "/r/stock_movements", title: ["Movements", "حركات المخزون"], perm: "inventory.read", icon: "ArrowLeftRight" },
    { href: "/inventory/count", title: ["Stock count", "الجرد"], perm: "inventory.update", icon: "ClipboardList" },
    { href: "/r/serial_numbers", title: ["Serial numbers", "الأرقام التسلسلية"], perm: "inventory.read", icon: "ScanBarcode" },
    { href: "/r/warehouses", title: ["Warehouses", "المستودعات"], perm: "inventory.read", icon: "Warehouse" },
    { href: "/r/production_orders", title: ["Production orders", "أوامر التصنيع"], perm: "inventory.read", icon: "Wrench" },
    { href: "/r/product_boms", title: ["Manufacturing BOMs", "مكونات التصنيع (BOM)"], perm: "inventory.read", icon: "ListChecks" },
  ] },
  { key: "procurement", title: ["Procurement", "المشتريات"], items: [
    { href: "/r/suppliers", title: ["Suppliers", "الموردون"], perm: "procurement.read", icon: "Truck" },
    { href: "/r/purchase_requests", title: ["Purchase requests", "طلبات الشراء"], perm: "procurement.read", icon: "ShoppingCart" },
    { href: "/r/supplier_quotes", title: ["Supplier quotes", "عروض الموردين"], perm: "procurement.read", icon: "FileSearch" },
    { href: "/r/purchase_orders", title: ["Purchase orders", "أوامر الشراء"], perm: "procurement.read", icon: "ShoppingCart" },
    { href: "/r/supplier_invoices", title: ["Supplier invoices", "فواتير الموردين"], perm: "procurement.read", icon: "ReceiptText" },
    { href: "/r/import_costs", title: ["Import costs", "تكاليف الاستيراد"], perm: "procurement.read", icon: "Scale" },
    { href: "/r/supplier_evaluations", title: ["Supplier ratings", "تقييم الموردين"], perm: "procurement.read", icon: "Star" },
  ] },
  { key: "finance", title: ["Finance & accounting", "المالية والمحاسبة"], items: [
    { href: "/finance/cash", title: ["Cash & banks", "الصندوق والبنوك"], perm: "finance.read", icon: "Landmark" },
    { href: "/r/payments", title: ["Payments & receipts", "المقبوضات والمدفوعات"], perm: "finance.read", icon: "CreditCard" },
    { href: "/r/expenses", title: ["Expenses", "المصروفات"], perm: "finance.read", icon: "ReceiptText" },
    { href: "/finance/journal", title: ["Journal entries", "القيود اليومية"], perm: "finance.read", icon: "BookOpen" },
    { href: "/finance/ledger", title: ["General ledger", "دفتر الأستاذ"], perm: "finance.read", icon: "NotebookText" },
    { href: "/r/accounts", title: ["Chart of accounts", "شجرة الحسابات"], perm: "finance.read", icon: "Landmark" },
    { href: "/r/cost_centers", title: ["Cost centers", "مراكز التكلفة"], perm: "finance.read", icon: "Target" },
    { href: "/r/accounting_periods", title: ["Accounting periods", "الفترات المحاسبية"], perm: "finance.read", icon: "Lock" },
  ] },
  { key: "projects", title: ["Projects & installation", "المشاريع والتركيب"], items: [
    { href: "/r/projects", title: ["Projects", "المشاريع"], perm: "projects.read", icon: "Sun" },
    { href: "/r/tasks", title: ["Tasks & schedule", "المهام والجدول"], perm: "projects.read", icon: "ListTodo" },
    { href: "/r/field_visits", title: ["Field operations", "الفرق الميدانية"], perm: "field.read", icon: "MapPin" },
  ] },
  { key: "maintenance", title: ["After-sales & maintenance", "الصيانة وما بعد البيع"], items: [
    { href: "/r/maintenance_requests", title: ["Maintenance requests", "طلبات الصيانة"], perm: "maintenance.read", icon: "Wrench" },
    { href: "/r/maintenance_schedules", title: ["Preventive schedules", "الصيانة الدورية"], perm: "maintenance.read", icon: "CalendarClock" },
    { href: "/r/installed_systems", title: ["Installed systems", "الأنظمة المركّبة"], perm: "maintenance.read", icon: "Sun" },
    { href: "/r/warranties", title: ["Warranties & life", "الضمانات وعمر الأجهزة"], perm: "maintenance.read", icon: "ShieldCheck" },
    { href: "/r/contracts?type=maintenance", title: ["Maintenance contracts", "عقود الصيانة"], perm: "maintenance.read", icon: "ScrollText" },
  ] },
  { key: "hr", title: ["Human resources", "الموارد البشرية"], items: [
    { href: "/r/employees", title: ["Employees", "الموظفون"], perm: "hr.read", icon: "ContactRound" },
    { href: "/r/departments", title: ["Departments", "الأقسام"], perm: "hr.read", icon: "Building2" },
    { href: "/r/positions", title: ["Job positions", "الوظائف"], perm: "hr.read", icon: "Briefcase" },
    { href: "/r/attendance", title: ["Attendance", "الحضور والانصراف"], perm: "hr.read", icon: "Clock" },
    { href: "/r/leave_requests", title: ["Leaves", "الإجازات"], perm: "hr.read", icon: "CalendarDays" },
    { href: "/hr/payroll", title: ["Payroll", "الرواتب"], perm: "hr.read", icon: "Wallet" },
    { href: "/r/employee_adjustments", title: ["Bonuses & deductions", "المكافآت والخصومات"], perm: "hr.read", icon: "Scale" },
    { href: "/r/performance_reviews", title: ["Performance", "تقييم الأداء"], perm: "hr.read", icon: "TrendingUp" },
    { href: "/r/trainings", title: ["Training & certificates", "التدريب والشهادات"], perm: "hr.read", icon: "GraduationCap" },
  ] },
  { key: "fleet", title: ["Fleet", "السيارات"], items: [
    { href: "/r/vehicles", title: ["Vehicles", "السيارات"], perm: "fleet.read", icon: "Truck" },
  ] },
  { key: "docs", title: ["Documents & reports", "المستندات والتقارير"], items: [
    { href: "/documents", title: ["Documents", "المستندات"], perm: "documents.read", icon: "FolderOpen" },
    { href: "/reports", title: ["Reports & analytics", "التقارير والتحليلات"], perm: "reports.read", icon: "ChartNoAxesCombined" },
  ] },
  { key: "admin", title: ["Administration", "الإدارة"], items: [
    { href: "/admin/users", title: ["Users & permissions", "المستخدمون والصلاحيات"], perm: "admin.read", icon: "ShieldCheck" },
    { href: "/r/branches", title: ["Branches", "الفروع"], perm: "admin.read", icon: "MapPin" },
    { href: "/admin/roles", title: ["Roles", "الأدوار"], perm: "admin.read", icon: "Shield" },
    { href: "/admin/workflows", title: ["Approval workflows", "مسارات الموافقات"], perm: "admin.read", icon: "Workflow" },
    { href: "/admin/customize", title: ["Self-customization", "التخصيص الذاتي"], perm: "admin.read", icon: "SlidersHorizontal" },
    { href: "/admin/fx", title: ["Today's exchange rates", "أسعار العملات اليوم"], perm: "admin.read", icon: "Banknote" },
    { href: "/admin/settings", title: ["Settings", "الإعدادات"], perm: "admin.read", icon: "Settings" },
    { href: "/admin/integrations", title: ["Integrations", "التكاملات"], perm: "admin.read", icon: "PlugZap" },
    { href: "/admin/backups", title: ["Backup & recovery", "النسخ الاحتياطي"], perm: "admin.read", icon: "DatabaseBackup" },
    { href: "/r/audit_logs", title: ["Audit log", "سجل التدقيق"], perm: "admin.read", icon: "History" },
    { href: "/r/login_logs", title: ["Login history", "سجل الدخول"], perm: "admin.read", icon: "LogIn" },
  ] },
];

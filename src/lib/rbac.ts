export const MODULES = [
  "dashboard", "crm", "sales", "projects", "inventory", "procurement", "finance",
  "hr", "field", "maintenance", "documents", "reports", "approvals", "admin",
] as const;
export const ACTIONS = ["read", "create", "update", "delete", "approve", "export"] as const;
export type Module = (typeof MODULES)[number];
export type Action = (typeof ACTIONS)[number];

export const MODULE_LABELS: Record<string, [string, string]> = {
  dashboard: ["Executive Dashboard", "لوحة الإدارة"],
  crm: ["CRM", "إدارة العملاء"],
  sales: ["Sales", "المبيعات"],
  projects: ["Solar Projects", "المشاريع الشمسية"],
  inventory: ["Inventory", "المخزون"],
  procurement: ["Procurement", "المشتريات"],
  finance: ["Finance & Accounting", "المالية والمحاسبة"],
  hr: ["Human Resources", "الموارد البشرية"],
  field: ["Field Operations", "الفرق الميدانية"],
  maintenance: ["Maintenance", "الصيانة وما بعد البيع"],
  documents: ["Documents", "المستندات"],
  reports: ["Reports", "التقارير"],
  approvals: ["Approvals", "الموافقات"],
  admin: ["Administration", "الإدارة والنظام"],
};
export const ACTION_LABELS: Record<string, [string, string]> = {
  read: ["View", "عرض"], create: ["Add", "إضافة"], update: ["Edit", "تعديل"],
  delete: ["Delete", "حذف"], approve: ["Approve", "اعتماد"], export: ["Export", "تصدير"],
};

export const allPerms = (): string[] => MODULES.flatMap((m) => ACTIONS.map((a) => `${m}.${a}`));
const full = (...ms: Module[]) => ms.flatMap((m) => ACTIONS.map((a) => `${m}.${a}`));
const some = (m: Module, ...as: Action[]) => as.map((a) => `${m}.${a}`);

export interface RoleDef { key: string; name: string; nameAr: string; perms: string[] }

export const ROLE_DEFS: RoleDef[] = [
  { key: "super_admin", name: "Super Admin", nameAr: "مدير النظام", perms: ["*"] },
  { key: "owner", name: "Company Owner", nameAr: "مالك الشركة", perms: ["*"] },
  { key: "general_manager", name: "General Manager", nameAr: "المدير العام",
    perms: allPerms().filter((p) => p !== "admin.delete") },
  { key: "finance_manager", name: "Finance Manager", nameAr: "المدير المالي",
    perms: [...full("finance", "reports", "approvals"), ...some("dashboard", "read"), ...some("sales", "read", "export", "approve"),
      ...some("procurement", "read", "approve", "export"), ...some("hr", "read", "approve"), ...some("projects", "read", "export"),
      ...some("crm", "read"), ...some("documents", "read", "create", "update"), ...some("inventory", "read", "export")] },
  { key: "accountant", name: "Accountant", nameAr: "محاسب",
    perms: [...some("finance", "read", "create", "update", "export"), ...some("sales", "read", "update"), ...some("procurement", "read", "update"),
      ...some("reports", "read", "export"), ...some("approvals", "read"), ...some("documents", "read", "create"), ...some("dashboard", "read"), ...some("crm", "read")] },
  { key: "sales_manager", name: "Sales Manager", nameAr: "مدير المبيعات",
    perms: [...full("crm", "sales"), ...some("projects", "read", "create", "update"), ...some("reports", "read", "export"), ...some("dashboard", "read"),
      ...some("documents", "read", "create", "update"), ...some("approvals", "read", "approve"), ...some("inventory", "read"), ...some("maintenance", "read")] },
  { key: "branch_manager", name: "Branch Manager", nameAr: "مدير فرع",
    perms: [...full("crm", "sales"), ...some("inventory", "read", "update"), ...some("projects", "read", "create", "update"),
      ...some("dashboard", "read"), ...some("documents", "read", "create", "update"), ...some("approvals", "read"),
      ...some("maintenance", "read"), ...some("reports", "read"), ...some("field", "read")] },
  { key: "sales_rep", name: "Sales Representative", nameAr: "مندوب مبيعات",
    perms: [...some("crm", "read", "create", "update"), ...some("sales", "read", "create", "update"), ...some("projects", "read"),
      ...some("documents", "read", "create"), ...some("dashboard", "read"), ...some("approvals", "read"), ...some("inventory", "read")] },
  { key: "project_manager", name: "Project Manager", nameAr: "مدير مشاريع",
    perms: [...full("projects", "field"), ...some("inventory", "read", "create", "update"), ...some("procurement", "read", "create", "update"),
      ...some("documents", "read", "create", "update", "delete"), ...some("dashboard", "read"), ...some("reports", "read", "export"), ...some("crm", "read"),
      ...some("maintenance", "read", "create", "update"), ...some("approvals", "read"), ...some("finance", "read")] },
  { key: "solar_engineer", name: "Solar Engineer", nameAr: "مهندس طاقة شمسية",
    perms: [...some("projects", "read", "create", "update"), ...some("field", "read", "create", "update"), ...some("inventory", "read"),
      ...some("documents", "read", "create", "update"), ...some("crm", "read"), ...some("maintenance", "read", "create", "update"), ...some("approvals", "read"), ...some("dashboard", "read")] },
  { key: "warehouse_manager", name: "Warehouse Manager", nameAr: "مدير المستودعات",
    perms: [...full("inventory"), ...some("procurement", "read", "update"), ...some("projects", "read"), ...some("documents", "read", "create"),
      ...some("reports", "read", "export"), ...some("approvals", "read"), ...some("dashboard", "read")] },
  { key: "procurement_officer", name: "Procurement Officer", nameAr: "مسؤول مشتريات",
    perms: [...some("procurement", "read", "create", "update", "export"), ...some("inventory", "read"), ...some("projects", "read"),
      ...some("documents", "read", "create"), ...some("approvals", "read"), ...some("reports", "read"), ...some("dashboard", "read")] },
  { key: "hr_manager", name: "HR Manager", nameAr: "مدير الموارد البشرية",
    perms: [...full("hr"), ...some("reports", "read", "export"), ...some("documents", "read", "create", "update"), ...some("approvals", "read", "approve"),
      ...some("dashboard", "read"), ...some("finance", "read")] },
  { key: "technician", name: "Technician", nameAr: "فني",
    perms: [...some("field", "read", "create", "update"), ...some("projects", "read"), ...some("inventory", "read", "create"),
      ...some("maintenance", "read", "create", "update"), ...some("documents", "read", "create"), ...some("approvals", "read")] },
  { key: "customer_support", name: "Customer Support", nameAr: "خدمة العملاء",
    perms: [...some("crm", "read", "create", "update"), ...full("maintenance"), ...some("field", "read", "create", "update"),
      ...some("sales", "read"), ...some("documents", "read", "create"), ...some("approvals", "read"), ...some("dashboard", "read"), ...some("projects", "read")] },
];

export function hasPerm(perms: string[] | Set<string>, perm: string): boolean {
  const has = (p: string) => (perms instanceof Set ? perms.has(p) : perms.includes(p));
  return has("*") ? true : has(perm);
}

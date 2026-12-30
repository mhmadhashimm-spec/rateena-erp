import {
  pgTable, serial, text, integer, numeric, boolean, timestamp, date, jsonb, doublePrecision, uniqueIndex, index,
} from "drizzle-orm/pg-core";

const money = (n: string) => numeric(n, { precision: 15, scale: 2 }).notNull().default("0");
const qty = (n: string) => numeric(n, { precision: 15, scale: 3 }).notNull().default("0");
const d = (n: string) => date(n, { mode: "string" });
const created = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
const ts = (n: string) => timestamp(n, { withTimezone: true });

/* ============ SECURITY / PLATFORM ============ */
export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull(),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: created(),
});

export const branches = pgTable("branches", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull(),
  isHq: boolean("is_hq").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: created(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  roleKey: text("role_key").notNull().default("sales_rep"),
  branchId: integer("branch_id").references(() => branches.id),
  priceIncreasePct: numeric("price_increase_pct", { precision: 5, scale: 2 }).notNull().default("0"),
  phone: text("phone"),
  isActive: boolean("is_active").notNull().default(true),
  grants: jsonb("grants").$type<string[]>().notNull().default([]),
  denies: jsonb("denies").$type<string[]>().notNull().default([]),
  preferences: jsonb("preferences").$type<Record<string, unknown>>().notNull().default({}),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  mfaEnabled: boolean("mfa_enabled").notNull().default(false),
  mfaSecretEnc: text("mfa_secret_enc"),
  mfaPendingSecretEnc: text("mfa_pending_secret_enc"),
  mfaBackupHashes: jsonb("mfa_backup_hashes").$type<string[]>().notNull().default([]),
  lockedUntil: ts("locked_until"),
  lastLoginAt: ts("last_login_at"),
  createdAt: created(),
});

export const sessions = pgTable("sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  branchId: integer("branch_id").references(() => branches.id),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: created(),
});

export const mfaChallenges = pgTable("mfa_challenges", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  branchId: integer("branch_id").references(() => branches.id),
  expiresAt: ts("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: created(),
}, (t) => [index("mfa_challenges_user_idx").on(t.userId), index("mfa_challenges_exp_idx").on(t.expiresAt)]);

export const loginLogs = pgTable("login_logs", {
  id: serial("id").primaryKey(),
  email: text("email"),
  userId: integer("user_id"),
  success: boolean("success").notNull().default(false),
  reason: text("reason"),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: created(),
});

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  userName: text("user_name"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  summary: text("summary"),
  changes: jsonb("changes"),
  ip: text("ip"),
  createdAt: created(),
}, (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_created_idx").on(t.createdAt)]);

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  severity: text("severity").notNull().default("info"),
  title: text("title").notNull(),
  titleAr: text("title_ar").notNull(),
  body: text("body"),
  bodyAr: text("body_ar"),
  link: text("link"),
  isRead: boolean("is_read").notNull().default(false),
  dedupeKey: text("dedupe_key"),
  createdAt: created(),
}, (t) => [uniqueIndex("notif_dedupe_idx").on(t.userId, t.dedupeKey), index("notif_user_idx").on(t.userId, t.isRead)]);

export const directMessages = pgTable("direct_messages", {
  id: serial("id").primaryKey(),
  senderId: integer("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  receiverId: integer("receiver_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: created(),
}, (t) => [index("dm_pair_idx").on(t.senderId, t.receiverId, t.createdAt), index("dm_receiver_unread_idx").on(t.receiverId, t.isRead)]);

export const broadcasts = pgTable("broadcasts", {
  id: serial("id").primaryKey(),
  senderId: integer("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  createdAt: created(),
});

export const broadcastReads = pgTable("broadcast_reads", {
  broadcastId: integer("broadcast_id").notNull().references(() => broadcasts.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  readAt: created(),
}, (t) => [index("broadcast_reads_user_idx").on(t.userId)]);

export const approvalFlows = pgTable("approval_flows", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  entityType: text("entity_type").notNull(),
  minAmount: money("min_amount"),
  steps: jsonb("steps").$type<{ role?: string; userId?: number; label?: string }[]>().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: created(),
});

export const approvalRequests = pgTable("approval_requests", {
  id: serial("id").primaryKey(),
  entityType: text("entity_type").notNull(),
  entityId: integer("entity_id").notNull(),
  title: text("title").notNull(),
  amount: money("amount"),
  requestedBy: integer("requested_by").references(() => users.id),
  steps: jsonb("steps").$type<{ role?: string; userId?: number; label?: string }[]>().notNull().default([]),
  currentStep: integer("current_step").notNull().default(0),
  status: text("status").notNull().default("pending"),
  history: jsonb("history").$type<unknown[]>().notNull().default([]),
  createdAt: created(),
  decidedAt: ts("decided_at"),
}, (t) => [index("appr_entity_idx").on(t.entityType, t.entityId)]);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const sequences = pgTable("sequences", {
  key: text("key").primaryKey(),
  value: integer("value").notNull().default(0),
});

/* ============ SELF-CUSTOMIZATION (custom fields / custom reports) ============ */
export const customFieldDefs = pgTable("custom_field_defs", {
  id: serial("id").primaryKey(),
  entity: text("entity").notNull(),
  labelEn: text("label_en").notNull().default(""),
  labelAr: text("label_ar").notNull().default(""),
  type: text("type").notNull().default("text"), // text|textarea|number|date|select|bool
  options: jsonb("options").$type<string[]>().notNull().default([]),
  required: boolean("required").notNull().default(false),
  showInList: boolean("show_in_list").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  sort: integer("sort").notNull().default(0),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const customFieldValues = pgTable("custom_field_values", {
  id: serial("id").primaryKey(),
  fieldId: integer("field_id").notNull().references(() => customFieldDefs.id, { onDelete: "cascade" }),
  entity: text("entity").notNull(),
  entityId: integer("entity_id").notNull(),
  valueText: text("value_text"),
  valueNumber: numeric("value_number", { precision: 18, scale: 4 }),
  valueDate: date("value_date", { mode: "string" }),
}, (t) => [uniqueIndex("uq_cfv_entity_field").on(t.entity, t.entityId, t.fieldId), index("ix_cfv_entity").on(t.entity, t.entityId)]);

export type CustomReportConfig = {
  columns: string[];
  filters?: { field: string; op: string; value?: string; value2?: string }[];
  groupBy?: string;
  aggregate?: { fn: "sum" | "count" | "avg"; field?: string };
  chart?: "table" | "bar";
};
export const customReports = pgTable("custom_reports", {
  id: serial("id").primaryKey(),
  nameEn: text("name_en").notNull().default(""),
  nameAr: text("name_ar").notNull().default(""),
  entity: text("entity").notNull(),
  config: jsonb("config").$type<CustomReportConfig>().notNull().default({ columns: [] }),
  shared: boolean("shared").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
  updatedAt: ts("updated_at"),
});

export const integrations = pgTable("integrations", {
  id: serial("id").primaryKey(),
  channel: text("channel").notNull(),
  name: text("name").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  config: text("config"),
  createdAt: created(),
});

export const messageOutbox = pgTable("message_outbox", {
  id: serial("id").primaryKey(),
  channel: text("channel").notNull(),
  recipient: text("recipient").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  status: text("status").notNull().default("queued"),
  entityType: text("entity_type"),
  entityId: integer("entity_id"),
  error: text("error"),
  createdAt: created(),
  sentAt: ts("sent_at"),
});

/* ============ HR (declared early for references) ============ */
export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
  createdAt: created(),
});

export const positions = pgTable("positions", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  departmentId: integer("department_id").references(() => departments.id),
  baseSalary: money("base_salary"),
  responsibilities: text("responsibilities"),
  createdAt: created(),
});

export const employees = pgTable("employees", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  userId: integer("user_id").references(() => users.id),
  departmentId: integer("department_id").references(() => departments.id),
  positionId: integer("position_id").references(() => positions.id),
  phone: text("phone"),
  email: text("email"),
  nationalId: text("national_id"),
  bankAccount: text("bank_account"),
  hireDate: d("hire_date"),
  status: text("status").notNull().default("active"),
  employmentType: text("employment_type").notNull().default("full_time"),
  baseSalary: money("base_salary"),
  allowances: money("allowances"),
  hourlyRate: money("hourly_rate"),
  address: text("address"),
  emergencyContact: text("emergency_contact"),
  notes: text("notes"),
  createdAt: created(),
});

export const attendance = pgTable("attendance", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  workDate: d("work_date").notNull(),
  checkIn: text("check_in"),
  checkOut: text("check_out"),
  status: text("status").notNull().default("present"),
  notes: text("notes"),
  createdAt: created(),
}, (t) => [uniqueIndex("att_emp_date").on(t.employeeId, t.workDate)]);

export const leaveRequests = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  type: text("type").notNull().default("annual"),
  startDate: d("start_date").notNull(),
  endDate: d("end_date").notNull(),
  days: integer("days").notNull().default(1),
  reason: text("reason"),
  status: text("status").notNull().default("draft"),
  createdAt: created(),
});

export const payrollRuns = pgTable("payroll_runs", {
  id: serial("id").primaryKey(),
  period: text("period").notNull().unique(),
  status: text("status").notNull().default("draft"),
  totalGross: money("total_gross"),
  totalDeductions: money("total_deductions"),
  totalNet: money("total_net"),
  journalEntryId: integer("journal_entry_id"),
  createdBy: integer("created_by"),
  paidAt: ts("paid_at"),
  createdAt: created(),
});

export const payslips = pgTable("payslips", {
  id: serial("id").primaryKey(),
  runId: integer("run_id").notNull().references(() => payrollRuns.id, { onDelete: "cascade" }),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  baseSalary: money("base_salary"),
  allowances: money("allowances"),
  commissions: money("commissions"),
  bonuses: money("bonuses"),
  deductions: money("deductions"),
  absenceDeduction: money("absence_deduction"),
  net: money("net"),
  createdAt: created(),
});

export const employeeAdjustments = pgTable("employee_adjustments", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  type: text("type").notNull().default("bonus"),
  amount: money("amount"),
  period: text("period").notNull(),
  reason: text("reason"),
  status: text("status").notNull().default("pending"),
  createdAt: created(),
});

export const performanceReviews = pgTable("performance_reviews", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  period: text("period").notNull(),
  score: integer("score").notNull().default(0),
  strengths: text("strengths"),
  improvements: text("improvements"),
  reviewerId: integer("reviewer_id").references(() => users.id),
  createdAt: created(),
});

export const trainings = pgTable("trainings", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  kind: text("kind").notNull().default("training"),
  title: text("title").notNull(),
  issuer: text("issuer"),
  issueDate: d("issue_date"),
  expiryDate: d("expiry_date"),
  notes: text("notes"),
  createdAt: created(),
});

/* ============ CRM ============ */
export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  type: text("type").notNull().default("individual"),
  contactPerson: text("contact_person"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  city: text("city"),
  country: text("country"),
  taxNumber: text("tax_number"),
  creditLimit: money("credit_limit"),
  creditDays: integer("credit_days").notNull().default(0),
  status: text("status").notNull().default("active"),
  branchId: integer("branch_id").references(() => branches.id),
  source: text("source"),
  assignedTo: integer("assigned_to").references(() => users.id),
  notes: text("notes"),
  createdAt: created(),
});

export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  company: text("company"),
  phone: text("phone"),
  email: text("email"),
  source: text("source"),
  stage: text("stage").notNull().default("new"),
  projectType: text("project_type"),
  estimatedValue: money("estimated_value"),
  expectedCloseDate: d("expected_close_date"),
  assignedTo: integer("assigned_to").references(() => users.id),
  customerId: integer("customer_id").references(() => customers.id),
  lostReason: text("lost_reason"),
  notes: text("notes"),
  createdAt: created(),
});

export const interactions = pgTable("interactions", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").references(() => customers.id),
  leadId: integer("lead_id").references(() => leads.id),
  type: text("type").notNull().default("call"),
  subject: text("subject").notNull(),
  notes: text("notes"),
  occurredAt: ts("occurred_at").defaultNow().notNull(),
  nextFollowUp: d("next_follow_up"),
  userId: integer("user_id").references(() => users.id),
  createdAt: created(),
});

/* ============ PROJECTS ============ */
export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  customerId: integer("customer_id").notNull().references(() => customers.id),
  type: text("type").notNull().default("residential"),
  status: text("status").notNull().default("planning"),
  systemType: text("system_type").notNull().default("on_grid"),
  address: text("address"),
  city: text("city"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  capacityKw: numeric("capacity_kw", { precision: 12, scale: 2 }).notNull().default("0"),
  dailyConsumptionKwh: numeric("daily_consumption_kwh", { precision: 12, scale: 2 }).notNull().default("0"),
  peakSunHours: numeric("peak_sun_hours", { precision: 4, scale: 2 }).notNull().default("5.5"),
  systemEfficiency: numeric("system_efficiency", { precision: 4, scale: 2 }).notNull().default("0.78"),
  autonomyDays: numeric("autonomy_days", { precision: 4, scale: 1 }).notNull().default("1"),
  contractValue: money("contract_value"),
  estimatedCost: money("estimated_cost"),
  startDate: d("start_date"),
  endDate: d("end_date"),
  actualEndDate: d("actual_end_date"),
  progress: integer("progress").notNull().default(0),
  managerId: integer("manager_id").references(() => users.id),
  engineerId: integer("engineer_id").references(() => users.id),
  description: text("description"),
  createdAt: created(),
});

export const projectLoads = pgTable("project_loads", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  watts: numeric("watts", { precision: 12, scale: 2 }).notNull().default("0"),
  quantity: integer("quantity").notNull().default(1),
  hoursPerDay: numeric("hours_per_day", { precision: 5, scale: 2 }).notNull().default("0"),
  surgeFactor: numeric("surge_factor", { precision: 4, scale: 2 }).notNull().default("1"),
  createdAt: created(),
});

export const projectTeam = pgTable("project_team", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => users.id),
  role: text("role").notNull().default("technician"),
  createdAt: created(),
}, (t) => [uniqueIndex("pteam_uq").on(t.projectId, t.userId)]);

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  phase: text("phase"),
  assigneeId: integer("assignee_id").references(() => users.id),
  createdBy: integer("created_by").references(() => users.id),
  startDate: d("start_date"),
  dueDate: d("due_date"),
  progress: integer("progress").notNull().default(0),
  priority: text("priority").notNull().default("medium"),
  status: text("status").notNull().default("todo"),
  createdAt: created(),
});

/* ============ INVENTORY ============ */
export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  sku: text("sku").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull().default("panel"),
  brand: text("brand"),
  model: text("model"),
  unit: text("unit").notNull().default("pcs"),
  costPrice: money("cost_price"),
  salePrice: money("sale_price"),
  priceCurrency: text("price_currency").notNull().default("USD"),
  reorderLevel: qty("reorder_level"),
  trackSerial: boolean("track_serial").notNull().default(false),
  warrantyMonths: integer("warranty_months").notNull().default(0),
  powerW: numeric("power_w", { precision: 12, scale: 2 }).notNull().default("0"),
  capacityKwh: numeric("capacity_kwh", { precision: 12, scale: 2 }).notNull().default("0"),
  voltageV: numeric("voltage_v", { precision: 8, scale: 2 }).notNull().default("0"),
  isActive: boolean("is_active").notNull().default(true),
  description: text("description"),
  createdAt: created(),
});

export const warehouses = pgTable("warehouses", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  location: text("location"),
  managerId: integer("manager_id").references(() => users.id),
  branchId: integer("branch_id").references(() => branches.id),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: created(),
});

export const stockMovements = pgTable("stock_movements", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id),
  warehouseId: integer("warehouse_id").notNull().references(() => warehouses.id),
  type: text("type").notNull(),
  quantity: qty("quantity"),
  unitCost: money("unit_cost"),
  projectId: integer("project_id").references(() => projects.id),
  refType: text("ref_type"),
  refId: integer("ref_id"),
  transferId: text("transfer_id"),
  note: text("note"),
  userId: integer("user_id").references(() => users.id),
  createdAt: created(),
}, (t) => [index("mov_prod_wh").on(t.productId, t.warehouseId), index("mov_project").on(t.projectId)]);

export const stockCounts = pgTable("stock_counts", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  warehouseId: integer("warehouse_id").notNull().references(() => warehouses.id),
  status: text("status").notNull().default("draft"),
  countDate: d("count_date").notNull(),
  notes: text("notes"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const stockCountLines = pgTable("stock_count_lines", {
  id: serial("id").primaryKey(),
  countId: integer("count_id").notNull().references(() => stockCounts.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => products.id),
  systemQty: qty("system_qty"),
  countedQty: qty("counted_qty"),
  difference: qty("difference"),
});

export const productBoms = pgTable("product_boms", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  componentId: integer("component_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  quantity: qty("quantity"),
  notes: text("notes"),
  createdAt: created(),
}, (t) => [uniqueIndex("uq_product_boms").on(t.productId, t.componentId)]);

export const productionOrders = pgTable("production_orders", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  productId: integer("product_id").notNull().references(() => products.id),
  warehouseId: integer("warehouse_id").notNull().references(() => warehouses.id),
  branchId: integer("branch_id").references(() => branches.id),
  quantity: qty("quantity"),
  producedQty: qty("produced_qty"),
  status: text("status").notNull().default("draft"),
  materialCost: money("material_cost"),
  unitCost: money("unit_cost"),
  startDate: d("start_date"),
  dueDate: d("due_date"),
  notes: text("notes"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const projectBom = pgTable("project_bom", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => products.id),
  quantity: qty("quantity"),
  unitCost: money("unit_cost"),
  unitPrice: money("unit_price"),
  issuedQty: qty("issued_qty"),
  notes: text("notes"),
  createdAt: created(),
});

/* ============ ACCOUNTING ============ */
export const accounts = pgTable("accounts", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull(),
  type: text("type").notNull(),
  subtype: text("subtype"),
  sysKey: text("sys_key").unique(),
  parentId: integer("parent_id"),
  isActive: boolean("is_active").notNull().default(true),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: created(),
});

export const costCenters = pgTable("cost_centers", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  projectId: integer("project_id").references(() => projects.id),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: created(),
});

export const journalEntries = pgTable("journal_entries", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  entryDate: d("entry_date").notNull(),
  description: text("description").notNull(),
  sourceType: text("source_type"),
  sourceId: integer("source_id"),
  status: text("status").notNull().default("posted"),
  reversalOf: integer("reversal_of"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
}, (t) => [uniqueIndex("je_source_uq").on(t.sourceType, t.sourceId)]);

export const journalLines = pgTable("journal_lines", {
  id: serial("id").primaryKey(),
  entryId: integer("entry_id").notNull().references(() => journalEntries.id, { onDelete: "cascade" }),
  accountId: integer("account_id").notNull().references(() => accounts.id),
  debit: money("debit"),
  credit: money("credit"),
  description: text("description"),
  projectId: integer("project_id").references(() => projects.id),
  costCenterId: integer("cost_center_id").references(() => costCenters.id),
  reconciled: boolean("reconciled").notNull().default(false),
  reconciledAt: ts("reconciled_at"),
}, (t) => [index("jl_account").on(t.accountId), index("jl_entry").on(t.entryId)]);

/* ============ SALES ============ */
export const quotes = pgTable("quotes", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  customerId: integer("customer_id").notNull().references(() => customers.id),
  branchId: integer("branch_id").references(() => branches.id),
  leadId: integer("lead_id").references(() => leads.id),
  projectId: integer("project_id").references(() => projects.id),
  status: text("status").notNull().default("draft"),
  issueDate: d("issue_date").notNull(),
  validUntil: d("valid_until"),
  subtotal: money("subtotal"),
  discountAmount: money("discount_amount"),
  taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("0"),
  taxAmount: money("tax_amount"),
  total: money("total"),
  salesRepId: integer("sales_rep_id").references(() => users.id),
  notes: text("notes"),
  terms: text("terms"),
  createdAt: created(),
});

export const salesOrders = pgTable("sales_orders", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  customerId: integer("customer_id").notNull().references(() => customers.id),
  branchId: integer("branch_id").references(() => branches.id),
  quoteId: integer("quote_id").references(() => quotes.id),
  projectId: integer("project_id").references(() => projects.id),
  status: text("status").notNull().default("draft"),
  orderDate: d("order_date").notNull(),
  deliveryDate: d("delivery_date"),
  subtotal: money("subtotal"),
  discountAmount: money("discount_amount"),
  taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("0"),
  taxAmount: money("tax_amount"),
  total: money("total"),
  salesRepId: integer("sales_rep_id").references(() => users.id),
  notes: text("notes"),
  createdAt: created(),
});

export const invoices = pgTable("invoices", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  customerId: integer("customer_id").notNull().references(() => customers.id),
  branchId: integer("branch_id").references(() => branches.id),
  walkinName: text("walkin_name"),
  walkinPhone: text("walkin_phone"),
  orderId: integer("order_id").references(() => salesOrders.id),
  projectId: integer("project_id").references(() => projects.id),
  status: text("status").notNull().default("draft"),
  issueDate: d("issue_date").notNull(),
  dueDate: d("due_date"),
  subtotal: money("subtotal"),
  discountAmount: money("discount_amount"),
  taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("0"),
  taxAmount: money("tax_amount"),
  total: money("total"),
  paidAmount: money("paid_amount"),
  salesRepId: integer("sales_rep_id").references(() => users.id),
  journalEntryId: integer("journal_entry_id"),
  notes: text("notes"),
  createdAt: created(),
});

export const salesLines = pgTable("sales_lines", {
  id: serial("id").primaryKey(),
  docType: text("doc_type").notNull(),
  docId: integer("doc_id").notNull(),
  productId: integer("product_id").references(() => products.id),
  description: text("description").notNull(),
  quantity: qty("quantity"),
  unitPrice: money("unit_price"),
  listPrice: money("list_price"),
  discountPct: numeric("discount_pct", { precision: 5, scale: 2 }).notNull().default("0"),
  lineTotal: money("line_total"),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [index("sl_doc").on(t.docType, t.docId)]);

export const proformaInvoices = pgTable("proforma_invoices", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  customerId: integer("customer_id").notNull().references(() => customers.id),
  branchId: integer("branch_id").references(() => branches.id),
  orderId: integer("order_id").references(() => salesOrders.id),
  quoteId: integer("quote_id").references(() => quotes.id),
  invoiceId: integer("invoice_id").references(() => invoices.id),
  projectId: integer("project_id").references(() => projects.id),
  status: text("status").notNull().default("draft"),
  issueDate: d("issue_date").notNull(),
  validUntil: d("valid_until"),
  subtotal: money("subtotal"),
  discountAmount: money("discount_amount"),
  taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("0"),
  taxAmount: money("tax_amount"),
  total: money("total"),
  salesRepId: integer("sales_rep_id").references(() => users.id),
  notes: text("notes"),
  terms: text("terms"),
  createdAt: created(),
});

export const commissions = pgTable("commissions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  invoiceId: integer("invoice_id").notNull().references(() => invoices.id),
  baseAmount: money("base_amount"),
  rate: numeric("rate", { precision: 5, scale: 2 }).notNull().default("0"),
  amount: money("amount"),
  status: text("status").notNull().default("pending"),
  createdAt: created(),
}, (t) => [uniqueIndex("comm_invoice_uq").on(t.invoiceId)]);

/* ============ PROCUREMENT ============ */
export const suppliers = pgTable("suppliers", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  category: text("category"),
  contactPerson: text("contact_person"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  city: text("city"),
  country: text("country"),
  taxNumber: text("tax_number"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  rating: numeric("rating", { precision: 3, scale: 1 }).notNull().default("0"),
  status: text("status").notNull().default("active"),
  notes: text("notes"),
  createdAt: created(),
});

export const purchaseRequests = pgTable("purchase_requests", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  projectId: integer("project_id").references(() => projects.id),
  requestedBy: integer("requested_by").references(() => users.id),
  status: text("status").notNull().default("draft"),
  priority: text("priority").notNull().default("medium"),
  neededBy: d("needed_by"),
  total: money("total"),
  notes: text("notes"),
  createdAt: created(),
});

export const supplierQuotes = pgTable("supplier_quotes", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  requestId: integer("request_id").references(() => purchaseRequests.id),
  supplierId: integer("supplier_id").notNull().references(() => suppliers.id),
  status: text("status").notNull().default("received"),
  quoteDate: d("quote_date").notNull(),
  validUntil: d("valid_until"),
  deliveryDays: integer("delivery_days").notNull().default(0),
  total: money("total"),
  notes: text("notes"),
  createdAt: created(),
});

export const purchaseOrders = pgTable("purchase_orders", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  supplierId: integer("supplier_id").notNull().references(() => suppliers.id),
  requestId: integer("request_id").references(() => purchaseRequests.id),
  quoteId: integer("quote_id").references(() => supplierQuotes.id),
  projectId: integer("project_id").references(() => projects.id),
  warehouseId: integer("warehouse_id").references(() => warehouses.id),
  status: text("status").notNull().default("draft"),
  orderDate: d("order_date").notNull(),
  expectedDate: d("expected_date"),
  shippingStatus: text("shipping_status").notNull().default("pending"),
  carrier: text("carrier"),
  trackingNo: text("tracking_no"),
  subtotal: money("subtotal"),
  taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("0"),
  taxAmount: money("tax_amount"),
  total: money("total"),
  notes: text("notes"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const importCosts = pgTable("import_costs", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  purchaseOrderId: integer("purchase_order_id").notNull().references(() => purchaseOrders.id),
  description: text("description").notNull(),
  amount: money("amount"),
  accountId: integer("account_id").references(() => accounts.id),
  costDate: d("cost_date").notNull(),
  status: text("status").notNull().default("draft"),
  allocatedTotal: money("allocated_total"),
  notes: text("notes"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const accountingPeriods = pgTable("accounting_periods", {
  id: serial("id").primaryKey(),
  periodKey: text("period_key").notNull().unique(),
  startDate: d("start_date").notNull(),
  endDate: d("end_date").notNull(),
  status: text("status").notNull().default("open"),
  closedBy: integer("closed_by").references(() => users.id),
  closedAt: ts("closed_at"),
  notes: text("notes"),
  createdAt: created(),
});

export const vehicles = pgTable("vehicles", {
  id: serial("id").primaryKey(),
  plate: text("plate").notNull().unique(),
  make: text("make"),
  model: text("model"),
  year: integer("year"),
  type: text("type").notNull().default("car"),
  status: text("status").notNull().default("active"),
  fuelType: text("fuel_type"),
  driverId: integer("driver_id").references(() => users.id),
  branchId: integer("branch_id").references(() => branches.id),
  odometer: qty("odometer"),
  insuranceExpiry: d("insurance_expiry"),
  registrationExpiry: d("registration_expiry"),
  purchaseDate: d("purchase_date"),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: created(),
});

export const vehicleLogs = pgTable("vehicle_logs", {
  id: serial("id").primaryKey(),
  vehicleId: integer("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  logDate: d("log_date").notNull(),
  type: text("type").notNull(),
  odometer: qty("odometer"),
  amount: money("amount"),
  description: text("description"),
  driverId: integer("driver_id").references(() => users.id),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const purchaseLines = pgTable("purchase_lines", {
  id: serial("id").primaryKey(),
  docType: text("doc_type").notNull(),
  docId: integer("doc_id").notNull(),
  productId: integer("product_id").references(() => products.id),
  description: text("description").notNull(),
  quantity: qty("quantity"),
  unitPrice: money("unit_price"),
  listPrice: money("list_price"),
  lineTotal: money("line_total"),
  receivedQty: qty("received_qty"),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [index("pl_doc").on(t.docType, t.docId)]);

export const goodsReceipts = pgTable("goods_receipts", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  orderId: integer("order_id").notNull().references(() => purchaseOrders.id),
  warehouseId: integer("warehouse_id").notNull().references(() => warehouses.id),
  receiptDate: d("receipt_date").notNull(),
  notes: text("notes"),
  receivedBy: integer("received_by").references(() => users.id),
  createdAt: created(),
});

export const supplierInvoices = pgTable("supplier_invoices", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  supplierRef: text("supplier_ref"),
  supplierId: integer("supplier_id").notNull().references(() => suppliers.id),
  orderId: integer("order_id").references(() => purchaseOrders.id),
  projectId: integer("project_id").references(() => projects.id),
  kind: text("kind").notNull().default("goods"),
  expenseAccountId: integer("expense_account_id").references(() => accounts.id),
  status: text("status").notNull().default("draft"),
  issueDate: d("issue_date").notNull(),
  dueDate: d("due_date"),
  subtotal: money("subtotal"),
  taxAmount: money("tax_amount"),
  total: money("total"),
  paidAmount: money("paid_amount"),
  journalEntryId: integer("journal_entry_id"),
  notes: text("notes"),
  createdAt: created(),
});

export const supplierEvaluations = pgTable("supplier_evaluations", {
  id: serial("id").primaryKey(),
  supplierId: integer("supplier_id").notNull().references(() => suppliers.id),
  orderId: integer("order_id").references(() => purchaseOrders.id),
  quality: integer("quality").notNull().default(3),
  delivery: integer("delivery").notNull().default(3),
  price: integer("price").notNull().default(3),
  comment: text("comment"),
  evaluatedBy: integer("evaluated_by").references(() => users.id),
  createdAt: created(),
});

/* ============ FINANCE (cont.) ============ */
export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  direction: text("direction").notNull(),
  customerId: integer("customer_id").references(() => customers.id),
  supplierId: integer("supplier_id").references(() => suppliers.id),
  invoiceId: integer("invoice_id").references(() => invoices.id),
  supplierInvoiceId: integer("supplier_invoice_id").references(() => supplierInvoices.id),
  accountId: integer("account_id").notNull().references(() => accounts.id),
  amount: money("amount"),
  method: text("method").notNull().default("bank_transfer"),
  paymentDate: d("payment_date").notNull(),
  reference: text("reference"),
  notes: text("notes"),
  status: text("status").notNull().default("posted"),
  journalEntryId: integer("journal_entry_id"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  expenseDate: d("expense_date").notNull(),
  accountId: integer("account_id").notNull().references(() => accounts.id),
  description: text("description").notNull(),
  amount: money("amount"),
  taxAmount: money("tax_amount"),
  paidFromAccountId: integer("paid_from_account_id").notNull().references(() => accounts.id),
  supplierId: integer("supplier_id").references(() => suppliers.id),
  projectId: integer("project_id").references(() => projects.id),
  costCenterId: integer("cost_center_id").references(() => costCenters.id),
  status: text("status").notNull().default("draft"),
  journalEntryId: integer("journal_entry_id"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const contracts = pgTable("contracts", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  type: text("type").notNull().default("sale"),
  title: text("title").notNull(),
  customerId: integer("customer_id").references(() => customers.id),
  supplierId: integer("supplier_id").references(() => suppliers.id),
  employeeId: integer("employee_id").references(() => employees.id),
  projectId: integer("project_id").references(() => projects.id),
  startDate: d("start_date"),
  endDate: d("end_date"),
  value: money("value"),
  status: text("status").notNull().default("draft"),
  autoRenew: boolean("auto_renew").notNull().default(false),
  notes: text("notes"),
  createdAt: created(),
});

/* ============ SERVICE: SYSTEMS / MAINTENANCE / SUPPORT ============ */
export const installedSystems = pgTable("installed_systems", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  customerId: integer("customer_id").notNull().references(() => customers.id),
  projectId: integer("project_id").references(() => projects.id),
  address: text("address"),
  capacityKw: numeric("capacity_kw", { precision: 12, scale: 2 }).notNull().default("0"),
  installDate: d("install_date"),
  status: text("status").notNull().default("active"),
  notes: text("notes"),
  createdAt: created(),
});

export const serialNumbers = pgTable("serial_numbers", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id),
  serial: text("serial").notNull(),
  warehouseId: integer("warehouse_id").references(() => warehouses.id),
  status: text("status").notNull().default("in_stock"),
  projectId: integer("project_id").references(() => projects.id),
  customerId: integer("customer_id").references(() => customers.id),
  systemId: integer("system_id").references(() => installedSystems.id),
  warrantyStart: d("warranty_start"),
  warrantyEnd: d("warranty_end"),
  receiptId: integer("receipt_id"),
  createdAt: created(),
}, (t) => [uniqueIndex("serial_uq").on(t.productId, t.serial)]);

export const warranties = pgTable("warranties", {
  id: serial("id").primaryKey(),
  systemId: integer("system_id").notNull().references(() => installedSystems.id),
  productId: integer("product_id").references(() => products.id),
  serialId: integer("serial_id").references(() => serialNumbers.id),
  type: text("type").notNull().default("product"),
  title: text("title").notNull(),
  startDate: d("start_date").notNull(),
  endDate: d("end_date").notNull(),
  expectedLifeYears: integer("expected_life_years").notNull().default(0),
  provider: text("provider"),
  notes: text("notes"),
  createdAt: created(),
});

export const maintenanceSchedules = pgTable("maintenance_schedules", {
  id: serial("id").primaryKey(),
  systemId: integer("system_id").notNull().references(() => installedSystems.id),
  contractId: integer("contract_id").references(() => contracts.id),
  title: text("title").notNull(),
  frequencyMonths: integer("frequency_months").notNull().default(6),
  nextDueDate: d("next_due_date").notNull(),
  lastDoneDate: d("last_done_date"),
  assignedTo: integer("assigned_to").references(() => users.id),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: created(),
});

export const maintenanceRequests = pgTable("maintenance_requests", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  systemId: integer("system_id").notNull().references(() => installedSystems.id),
  customerId: integer("customer_id").references(() => customers.id),
  scheduleId: integer("schedule_id").references(() => maintenanceSchedules.id),
  kind: text("kind").notNull().default("corrective"),
  priority: text("priority").notNull().default("medium"),
  description: text("description").notNull(),
  status: text("status").notNull().default("open"),
  assignedTo: integer("assigned_to").references(() => users.id),
  scheduledDate: d("scheduled_date"),
  resolvedAt: ts("resolved_at"),
  resolution: text("resolution"),
  laborCost: money("labor_cost"),
  warrantyCovered: boolean("warranty_covered").notNull().default(false),
  createdAt: created(),
});

export const tickets = pgTable("tickets", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  customerId: integer("customer_id").notNull().references(() => customers.id),
  projectId: integer("project_id").references(() => projects.id),
  systemId: integer("system_id").references(() => installedSystems.id),
  kind: text("kind").notNull().default("complaint"),
  subject: text("subject").notNull(),
  description: text("description"),
  priority: text("priority").notNull().default("medium"),
  status: text("status").notNull().default("open"),
  assignedTo: integer("assigned_to").references(() => users.id),
  resolution: text("resolution"),
  resolvedAt: ts("resolved_at"),
  createdAt: created(),
});

export const fieldVisits = pgTable("field_visits", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(),
  kind: text("kind").notNull().default("installation"),
  projectId: integer("project_id").references(() => projects.id),
  customerId: integer("customer_id").references(() => customers.id),
  maintenanceRequestId: integer("maintenance_request_id").references(() => maintenanceRequests.id),
  teamLeadId: integer("team_lead_id").references(() => users.id),
  memberIds: jsonb("member_ids").$type<number[]>().notNull().default([]),
  scheduledAt: ts("scheduled_at").notNull(),
  address: text("address"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  status: text("status").notNull().default("scheduled"),
  checklist: jsonb("checklist").$type<{ label: string; done: boolean }[]>().notNull().default([]),
  report: text("report"),
  hoursWorked: numeric("hours_worked", { precision: 6, scale: 2 }).notNull().default("0"),
  startedAt: ts("started_at"),
  completedAt: ts("completed_at"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

/* ============ DOCUMENTS ============ */
export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull().default("other"),
  entityType: text("entity_type"),
  entityId: integer("entity_id"),
  fileName: text("file_name").notNull(),
  storedName: text("stored_name").notNull(),
  mimeType: text("mime_type"),
  size: integer("size").notNull().default(0),
  accessLevel: text("access_level").notNull().default("all"),
  allowedRoles: jsonb("allowed_roles").$type<string[]>().notNull().default([]),
  tags: text("tags"),
  uploadedBy: integer("uploaded_by").references(() => users.id),
  createdAt: created(),
}, (t) => [index("doc_entity").on(t.entityType, t.entityId)]);

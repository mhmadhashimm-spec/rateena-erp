import { q1, today, type Db } from "@/lib/sql";
import { nextNumber } from "@/lib/posting";

export interface HookCtx { mode: "create" | "update"; user: { id: number; name: string }; old?: any; c: Db }
export interface Hook {
  before?: (clean: Record<string, any>, x: HookCtx) => Promise<void>;
  after?: (row: any, x: HookCtx) => Promise<void>;
  afterDelete?: (row: any, c: Db) => Promise<void>;
  lock?: (row: any, mode: "update" | "delete") => string | null;
}

export const CHECKLISTS: Record<string, string[]> = {
  installation: ["Site safety briefing completed", "Mounting structure installed & leveled", "Panels mounted and secured", "DC cabling & MC4 connectors verified",
    "Inverter installed and ventilated", "AC/DC protection & breakers installed", "Earthing & lightning protection verified", "Battery bank installed (if any)",
    "Labelling & signage applied", "System commissioning test passed", "Customer walkthrough & handover"],
  survey: ["Roof / land condition inspected", "Shading analysis done", "Measurements & photos taken", "Main distribution board inspected", "Load list confirmed with customer"],
  inspection: ["Visual inspection of panels", "Inverter status & error log checked", "Cable & connector inspection", "Earthing check", "Performance reading recorded"],
  testing: ["Insulation resistance test", "Open-circuit voltage & short-circuit current", "Inverter synchronization test", "Monitoring system online", "Test report signed"],
  maintenance: ["Panels cleaned", "Connections tightened", "Inverter firmware / logs checked", "Battery health test", "Report completed"],
  delivery: ["Material checked against delivery note", "Items counted & serials recorded", "Storage secured"],
};

const draftLock = (what: string) => (row: any) => (row.status !== "draft" ? `${what} can only be modified while in draft status` : null);

async function recalcProjectProgress(projectId: number | null, c: Db) {
  if (!projectId) return;
  await c.query(
    `UPDATE projects SET progress = COALESCE((SELECT ROUND(AVG(progress))::int FROM tasks WHERE project_id=$1), progress) WHERE id=$1 AND status NOT IN ('delivered')`, [projectId]);
}

const defaultTax = async (clean: Record<string, any>, x: HookCtx) => {
  if (x.mode === "create" && clean.tax_rate == null) {
    const s = await q1("SELECT value FROM settings WHERE key='tax_rate'", [], x.c);
    clean.tax_rate = Number(s?.value ?? 0) || 0;
  }
};

export const HOOKS: Record<string, Hook> = {
  quotes: { before: defaultTax, lock: draftLock("Quotation"), afterDelete: async (r, c) => { await c.query("DELETE FROM sales_lines WHERE doc_type='quote' AND doc_id=$1", [r.id]); } },
  sales_orders: { before: defaultTax, lock: draftLock("Sales order"), afterDelete: async (r, c) => { await c.query("DELETE FROM sales_lines WHERE doc_type='order' AND doc_id=$1", [r.id]); } },
  invoices: { before: defaultTax, lock: draftLock("Invoice"), afterDelete: async (r, c) => { await c.query("DELETE FROM sales_lines WHERE doc_type='invoice' AND doc_id=$1", [r.id]); } },
  proforma_invoices: { before: defaultTax, lock: draftLock("Proforma invoice"), afterDelete: async (r, c) => { await c.query("DELETE FROM sales_lines WHERE doc_type='proforma' AND doc_id=$1", [r.id]); } },
  purchase_requests: { lock: draftLock("Purchase request"), afterDelete: async (r, c) => { await c.query("DELETE FROM purchase_lines WHERE doc_type='request' AND doc_id=$1", [r.id]); } },
  purchase_orders: { before: defaultTax, lock: (row, mode) => (row.status === "draft" || (mode === "update" && ["approved", "sent", "partial"].includes(row.status)) ? null : "Purchase order is locked"),
    afterDelete: async (r, c) => { await c.query("DELETE FROM purchase_lines WHERE doc_type='order' AND doc_id=$1", [r.id]); } },
  supplier_quotes: { afterDelete: async (r, c) => { await c.query("DELETE FROM purchase_lines WHERE doc_type='quote' AND doc_id=$1", [r.id]); } },
  supplier_invoices: {
    lock: draftLock("Supplier invoice"),
    before: async (clean, x) => {
      const sub = clean.subtotal ?? x.old?.subtotal ?? 0, tax = clean.tax_amount ?? x.old?.taxAmount ?? 0;
      clean.total = Number(sub) + Number(tax);
    },
  },
  expenses: { lock: draftLock("Expense") },
  leave_requests: { lock: draftLock("Leave request") },
  employee_adjustments: { lock: (r) => (r.status === "applied" ? "Applied adjustments cannot be changed" : null) },
  tickets: {
    before: async (clean) => {
      if (clean.status === "resolved" || clean.status === "closed") clean.resolved_at = new Date();
    },
  },
  maintenance_requests: {
    before: async (clean) => {
      if (clean.status === "resolved" || clean.status === "closed") clean.resolved_at = new Date();
    },
    after: async (row, x) => {
      if (row.status === "resolved" || row.status === "closed") {
        if (row.scheduleId && x.old?.status !== row.status) {
          await x.c.query(
            `UPDATE maintenance_schedules SET last_done_date=CURRENT_DATE, next_due_date = (CURRENT_DATE + (frequency_months * interval '1 month'))::date WHERE id=$1`, [row.scheduleId]);
        }
      }
    },
  },
  tasks: {
    after: async (row, x) => { await recalcProjectProgress(row.projectId, x.c); if (x.old && x.old.projectId !== row.projectId) await recalcProjectProgress(x.old.projectId, x.c); },
    afterDelete: async (r, c) => { await recalcProjectProgress(r.projectId, c); },
  },
  supplier_evaluations: {
    after: async (row, x) => {
      await x.c.query(
        `UPDATE suppliers SET rating = COALESCE((SELECT ROUND(AVG((quality+delivery+price)/3.0),1) FROM supplier_evaluations WHERE supplier_id=$1),0) WHERE id=$1`, [row.supplierId]);
    },
  },
  project_bom: {
    before: async (clean, x) => {
      if (x.mode === "create" && clean.product_id) {
        const p = await q1("SELECT cost_price, sale_price FROM products WHERE id=$1", [clean.product_id], x.c);
        if (p) {
          if (!clean.unit_cost) clean.unit_cost = p.costPrice;
          if (!clean.unit_price) clean.unit_price = p.salePrice;
        }
      }
    },
  },
  field_visits: {
    before: async (clean, x) => {
      if (x.mode === "create" && (!clean.checklist || clean.checklist === "[]")) {
        const items = (CHECKLISTS[clean.kind as string] ?? []).map((label) => ({ label, done: false }));
        clean.checklist = JSON.stringify(items);
      }
      if (x.mode === "create" && clean.project_id && (!clean.address || !clean.latitude)) {
        const p = await q1("SELECT address, latitude, longitude, customer_id FROM projects WHERE id=$1", [clean.project_id], x.c);
        if (p) {
          clean.address = clean.address ?? p.address; clean.latitude = clean.latitude ?? p.latitude; clean.longitude = clean.longitude ?? p.longitude;
          clean.customer_id = clean.customer_id ?? p.customerId;
        }
      }
    },
  },
  projects: {
    after: async (row, x) => {
      if (row.status === "delivered" && x.old && x.old.status !== "delivered") {
        await x.c.query("UPDATE projects SET actual_end_date = COALESCE(actual_end_date, $2), progress = 100 WHERE id=$1", [row.id, today()]);
        const ex = await q1("SELECT id FROM installed_systems WHERE project_id=$1", [row.id], x.c);
        if (!ex) {
          const code = await nextNumber(x.c, "SYS");
          await x.c.query(
            `INSERT INTO installed_systems (code, name, customer_id, project_id, address, capacity_kw, install_date) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [code, row.name, row.customerId, row.id, row.address, row.capacityKw, today()]);
        }
      }
    },
  },
};

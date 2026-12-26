import type { PoolClient } from "pg";
import { q, q1, num, today } from "@/lib/sql";
import { tx } from "@/lib/sql";
import { nextNumber, notifyUsers } from "@/lib/posting";
import { getSetting } from "@/lib/auth";
import { pool } from "@/db";

/** Auto-generates maintenance requests for preventive schedules that are due within `daysAhead` days. */
export async function generateDueMaintenance(c: PoolClient, daysAhead = 7): Promise<number> {
  const due = await q(
    `SELECT s.*, sys.customer_id FROM maintenance_schedules s JOIN installed_systems sys ON sys.id = s.system_id
      WHERE s.is_active AND s.next_due_date <= CURRENT_DATE + ($1::int * interval '1 day')
        AND NOT EXISTS (SELECT 1 FROM maintenance_requests r WHERE r.schedule_id = s.id AND r.status NOT IN ('resolved','closed'))`, [daysAhead], c);
  for (const s of due) {
    const number = await nextNumber(c, "MR");
    await c.query(
      `INSERT INTO maintenance_requests (number, system_id, customer_id, schedule_id, kind, priority, description, assigned_to, scheduled_date, status)
       VALUES ($1,$2,$3,$4,'preventive','medium',$5,$6,$7,$8)`,
      [number, s.systemId, s.customerId, s.id, `Scheduled preventive maintenance: ${s.title}`, s.assignedTo, s.nextDueDate, s.assignedTo ? "assigned" : "open"]);
  }
  return due.length;
}

/** Central rules engine: generates notifications (de-duplicated) for all operational alerts. */
export async function runAutomation(force = false) {
  const last = await getSetting<number>("automation_last_run", 0);
  if (!force && Date.now() - last < 10 * 60_000) return { skipped: true };
  const counts: Record<string, number> = {};
  await tx(async (c) => {
    const warnDays = num(await getSetting("warranty_alert_days", 60)) || 60;
    const day = today();
    const push = async (k: string, n: number) => { counts[k] = (counts[k] ?? 0) + n; };

    // 1. late projects
    for (const p of await q(`SELECT id, code, name, end_date FROM projects WHERE end_date < CURRENT_DATE AND status NOT IN ('delivered','cancelled')`, [], c)) {
      await notifyUsers(c, { permission: "projects.update", type: "project_late", severity: "critical", title: `Project ${p.code} is overdue`, titleAr: `المشروع ${p.code} متأخر`,
        body: `${p.name} — planned end ${p.endDate}`, bodyAr: `${p.name} — الانتهاء المخطط ${p.endDate}`, link: `/r/projects/${p.id}`, dedupe: `project-late:${p.id}` });
      await push("projects", 1);
    }
    // 2. low stock
    for (const s of await q(
      `SELECT p.id, p.sku, p.name, p.reorder_level, COALESCE(SUM(m.quantity),0) AS bal FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id
        WHERE p.is_active AND p.reorder_level > 0 GROUP BY p.id HAVING COALESCE(SUM(m.quantity),0) <= p.reorder_level`, [], c)) {
      await notifyUsers(c, { permission: "inventory.update", type: "low_stock", severity: "warning", title: `Low stock: ${s.sku}`, titleAr: `مخزون منخفض: ${s.sku}`,
        body: `${s.name}: ${s.bal} (reorder level ${s.reorderLevel})`, bodyAr: `${s.name}: ${s.bal} (حد إعادة الطلب ${s.reorderLevel})`, link: `/inventory/balances`, dedupe: `low-stock:${s.id}:${day.slice(0, 7)}` });
      await push("low_stock", 1);
    }
    // 3. overdue customer invoices
    for (const i of await q(`SELECT id, number, total, paid_amount, due_date FROM invoices WHERE status IN ('issued','partial') AND due_date < CURRENT_DATE`, [], c)) {
      await notifyUsers(c, { permission: "finance.update", type: "invoice_overdue", severity: "warning", title: `Invoice ${i.number} is overdue`, titleAr: `الفاتورة ${i.number} مستحقة السداد`,
        body: `Outstanding ${(num(i.total) - num(i.paidAmount)).toFixed(2)} — due ${i.dueDate}`, bodyAr: `المتبقي ${(num(i.total) - num(i.paidAmount)).toFixed(2)} — الاستحقاق ${i.dueDate}`, link: `/r/invoices/${i.id}`, dedupe: `inv-overdue:${i.id}:${day.slice(0, 7)}` });
      await push("invoices", 1);
    }
    // 4. supplier invoices due in 7 days
    for (const i of await q(`SELECT id, number, total, paid_amount, due_date FROM supplier_invoices WHERE status IN ('posted','partial') AND due_date <= CURRENT_DATE + interval '7 days'`, [], c)) {
      await notifyUsers(c, { permission: "finance.update", type: "supplier_invoice_due", severity: "warning", title: `Supplier invoice ${i.number} due ${i.dueDate}`, titleAr: `فاتورة المورد ${i.number} تستحق ${i.dueDate}`,
        link: `/r/supplier_invoices/${i.id}`, dedupe: `sinv-due:${i.id}` });
      await push("supplier_invoices", 1);
    }
    // 5. warranties
    for (const w of await q(`SELECT w.id, w.title, w.end_date, s.name AS system_name FROM warranties w JOIN installed_systems s ON s.id=w.system_id
        WHERE w.end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + ($1::int * interval '1 day')`, [warnDays], c)) {
      await notifyUsers(c, { permission: "maintenance.update", type: "warranty_expiry", severity: "info", title: `Warranty expiring: ${w.title}`, titleAr: `ضمان على وشك الانتهاء: ${w.title}`,
        body: `${w.systemName} — ${w.endDate}`, bodyAr: `${w.systemName} — ${w.endDate}`, link: `/r/warranties`, dedupe: `warranty:${w.id}` });
      await push("warranties", 1);
    }
    // 6. tasks overdue / due soon
    for (const t of await q(`SELECT id, title, due_date, assignee_id FROM tasks WHERE status <> 'done' AND assignee_id IS NOT NULL AND due_date <= CURRENT_DATE + interval '1 day'`, [], c)) {
      const late = t.dueDate < day;
      await notifyUsers(c, { userIds: [t.assigneeId], type: "task", severity: late ? "critical" : "info", title: `${late ? "Overdue task" : "Task due soon"}: ${t.title}`, titleAr: `${late ? "مهمة متأخرة" : "مهمة قريبة الاستحقاق"}: ${t.title}`,
        link: `/r/tasks`, dedupe: `task:${t.id}:${late ? "late" : "soon"}` });
      await push("tasks", 1);
    }
    // 7. pending purchase requests / approvals for approvers
    for (const r of await q(`SELECT id, number FROM purchase_requests WHERE status='approved'`, [], c)) {
      await notifyUsers(c, { permission: "procurement.create", type: "purchase_request", severity: "info", title: `Approved purchase request ${r.number} awaits ordering`, titleAr: `طلب الشراء ${r.number} معتمد وينتظر إصدار أمر شراء`, link: `/r/purchase_requests/${r.id}`, dedupe: `pr-ready:${r.id}` });
      await push("purchase_requests", 1);
    }
    // 8. maintenance
    const gen = await generateDueMaintenance(c, 7);
    await push("maintenance_generated", gen);
    for (const m of await q(`SELECT id, number, scheduled_date FROM maintenance_requests WHERE status IN ('open','assigned') AND scheduled_date <= CURRENT_DATE + interval '3 days'`, [], c)) {
      await notifyUsers(c, { permission: "maintenance.update", type: "maintenance", severity: "warning", title: `Maintenance ${m.number} scheduled ${m.scheduledDate}`, titleAr: `الصيانة ${m.number} مجدولة في ${m.scheduledDate}`, link: `/r/maintenance_requests/${m.id}`, dedupe: `maint:${m.id}` });
      await push("maintenance", 1);
    }
    // 9. expiring contracts
    for (const k of await q(`SELECT id, number, title, end_date FROM contracts WHERE status='active' AND end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + interval '30 days'`, [], c)) {
      await notifyUsers(c, { permission: "sales.update", type: "contract_expiry", severity: "info", title: `Contract ${k.number} expires ${k.endDate}`, titleAr: `العقد ${k.number} ينتهي في ${k.endDate}`, link: `/r/contracts/${k.id}`, dedupe: `contract:${k.id}` });
      await push("contracts", 1);
    }
    // 10. quotations expiring within 3 days (before they silently expire below)
    for (const qt of await q(`SELECT id, number, valid_until FROM quotes WHERE status IN ('draft','sent') AND valid_until BETWEEN CURRENT_DATE AND CURRENT_DATE + interval '3 days'`, [], c)) {
      await notifyUsers(c, { permission: "sales.update", type: "quote_expiry", severity: "warning", title: `Quotation ${qt.number} expires ${qt.validUntil}`, titleAr: `عرض السعر ${qt.number} ينتهي ${qt.validUntil}`, link: `/r/quotes/${qt.id}`, dedupe: `quote-expiry:${qt.id}` });
      await push("quotes", 1);
    }
    await c.query("UPDATE contracts SET status='expired' WHERE status='active' AND end_date < CURRENT_DATE");
    await c.query("UPDATE quotes SET status='expired' WHERE status IN ('sent','approved') AND valid_until < CURRENT_DATE");
    await c.query(`INSERT INTO settings (key, value) VALUES ('automation_last_run', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(Date.now())]);
  });
  void pool; void q1;
  return { ok: true, counts };
}

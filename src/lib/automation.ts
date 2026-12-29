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
    const dueSoonDays = Math.max(0, num(await getSetting("invoice_due_soon_days", 3)));
    const supplierDueDays = Math.max(0, num(await getSetting("supplier_due_days", 7)));
    const quoteFollowDays = Math.max(0, num(await getSetting("quote_followup_days", 7)));
    const day = today();
    const push = async (k: string, n: number) => { counts[k] = (counts[k] ?? 0) + n; };

    // 1. late projects
    for (const p of await q(`SELECT id, code, name, end_date FROM projects WHERE end_date < CURRENT_DATE AND status NOT IN ('delivered','cancelled')`, [], c)) {
      await notifyUsers(c, { permission: "projects.update", type: "project_late", severity: "critical", title: `Project ${p.code} is overdue`, titleAr: `المشروع ${p.code} متأخر`,
        body: `${p.name} — planned end ${p.endDate}`, bodyAr: `${p.name} — الانتهاء المخطط ${p.endDate}`, link: `/r/projects/${p.id}`, dedupe: `project-late:${p.id}` });
      await push("projects", 1);
    }
    // 2. low / negative stock — per warehouse, branch-scoped recipients.
    // Products never stocked anywhere alert once globally; otherwise each stocked warehouse alerts its branch.
    const stockRows = await q(
      `SELECT p.id AS pid, p.sku, p.name, p.reorder_level, w.id AS wid, w.code AS wcode, w.branch_id AS wbranch,
              COALESCE(SUM(m.quantity),0) AS bal, COUNT(m.id) AS nmov,
              EXISTS (SELECT 1 FROM stock_movements x WHERE x.product_id = p.id) AS has_any
         FROM products p CROSS JOIN warehouses w
         LEFT JOIN stock_movements m ON m.product_id = p.id AND m.warehouse_id = w.id
        WHERE p.is_active AND w.is_active AND p.reorder_level > 0
        GROUP BY p.id, w.id
       HAVING COALESCE(SUM(m.quantity),0) <= p.reorder_level`, [], c);
    const globalLowDone = new Set<number>();
    for (const s of stockRows) {
      const bal = num(s.bal);
      const negative = bal < -0.0005;
      if (!s.hasAny) {
        if (globalLowDone.has(s.pid)) continue;
        globalLowDone.add(s.pid);
        await notifyUsers(c, { permission: "inventory.update", type: negative ? "negative_stock" : "low_stock", severity: negative ? "critical" : "warning",
          title: `Low stock: ${s.sku}`, titleAr: `مخزون منخفض: ${s.sku}`,
          body: `${s.name} — never stocked (reorder level ${s.reorderLevel})`, bodyAr: `${s.name} — لم يُخزَّن قط (حد إعادة الطلب ${s.reorderLevel})`,
          link: `/inventory/balances`, dedupe: `${negative ? "neg" : "low"}-stock-global:${s.pid}:${day.slice(0, 7)}` });
        await push("low_stock", 1);
        continue;
      }
      if (Number(s.nmov) === 0) continue; // stocked elsewhere; this warehouse simply doesn't carry it
      await notifyUsers(c, { permission: "inventory.update", branchId: s.wbranch ?? undefined, type: negative ? "negative_stock" : "low_stock", severity: negative ? "critical" : "warning",
        title: `${negative ? "Negative stock" : "Low stock"}: ${s.sku} @ ${s.wcode}`, titleAr: `${negative ? "مخزون سالب" : "مخزون منخفض"}: ${s.sku} @ ${s.wcode}`,
        body: `${s.name}: ${s.bal} in ${s.wcode} (reorder level ${s.reorderLevel})`, bodyAr: `${s.name}: ${s.bal} في ${s.wcode} (حد إعادة الطلب ${s.reorderLevel})`,
        link: `/inventory/balances`, dedupe: `${negative ? "neg" : "low"}-stock-wh:${s.pid}:${s.wid}:${day.slice(0, 7)}` });
      await push("low_stock", 1);
    }
    // 3. overdue customer invoices (branch-scoped) + due soon
    for (const i of await q(`SELECT id, number, total, paid_amount, due_date, branch_id FROM invoices WHERE status IN ('issued','partial') AND due_date < CURRENT_DATE`, [], c)) {
      await notifyUsers(c, { permission: "finance.update", branchId: i.branchId ?? undefined, type: "invoice_overdue", severity: "warning", title: `Invoice ${i.number} is overdue`, titleAr: `الفاتورة ${i.number} مستحقة السداد`,
        body: `Outstanding ${(num(i.total) - num(i.paidAmount)).toFixed(2)} — due ${i.dueDate}`, bodyAr: `المتبقي ${(num(i.total) - num(i.paidAmount)).toFixed(2)} — الاستحقاق ${i.dueDate}`, link: `/r/invoices/${i.id}`, dedupe: `inv-overdue:${i.id}:${day.slice(0, 7)}` });
      await push("invoices", 1);
    }
    if (dueSoonDays > 0) for (const i of await q(`SELECT id, number, total, paid_amount, due_date, branch_id FROM invoices WHERE status IN ('issued','partial') AND due_date BETWEEN CURRENT_DATE AND CURRENT_DATE + ($1::int * interval '1 day')`, [dueSoonDays], c)) {
      await notifyUsers(c, { permission: "finance.update", branchId: i.branchId ?? undefined, type: "invoice_due_soon", severity: "info", title: `Invoice ${i.number} due ${i.dueDate}`, titleAr: `الفاتورة ${i.number} تستحق ${i.dueDate}`,
        body: `Outstanding ${(num(i.total) - num(i.paidAmount)).toFixed(2)}`, bodyAr: `المتبقي ${(num(i.total) - num(i.paidAmount)).toFixed(2)}`, link: `/r/invoices/${i.id}`, dedupe: `inv-due-soon:${i.id}` });
      await push("invoices_due_soon", 1);
    }
    // 4. supplier invoices due within the configured window
    for (const i of await q(`SELECT id, number, total, paid_amount, due_date FROM supplier_invoices WHERE status IN ('posted','partial') AND due_date BETWEEN CURRENT_DATE - interval '30 days' AND CURRENT_DATE + ($1::int * interval '1 day')`, [supplierDueDays], c)) {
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
    for (const qt of await q(`SELECT id, number, valid_until, branch_id FROM quotes WHERE status IN ('draft','sent') AND valid_until BETWEEN CURRENT_DATE AND CURRENT_DATE + interval '3 days'`, [], c)) {
      await notifyUsers(c, { permission: "sales.update", branchId: qt.branchId ?? undefined, type: "quote_expiry", severity: "warning", title: `Quotation ${qt.number} expires ${qt.validUntil}`, titleAr: `عرض السعر ${qt.number} ينتهي ${qt.validUntil}`, link: `/r/quotes/${qt.id}`, dedupe: `quote-expiry:${qt.id}` });
      await push("quotes", 1);
    }
    // 11. production orders overdue (due date passed, not completed)
    for (const o of await q(`SELECT id, number, due_date, quantity, produced_qty, branch_id FROM production_orders WHERE status IN ('draft','in_progress') AND due_date IS NOT NULL AND due_date < CURRENT_DATE`, [], c)) {
      await notifyUsers(c, { permission: "inventory.update", branchId: o.branchId ?? undefined, type: "production_overdue", severity: "critical",
        title: `Production order ${o.number} is overdue`, titleAr: `أمر التصنيع ${o.number} متأخر`,
        body: `Produced ${o.producedQty} of ${o.quantity} — due ${o.dueDate}`, bodyAr: `أُنجز ${o.producedQty} من ${o.quantity} — الاستلام كان ${o.dueDate}`,
        link: `/r/production_orders/${o.id}`, dedupe: `prod-overdue:${o.id}:${day.slice(0, 7)}` });
      await push("production_overdue", 1);
    }
    // 12. production materials shortage on draft orders (BOM need > available in the order warehouse)
    const shortageOrders = new Map<number, any>();
    for (const r of await q(
      `SELECT o.id AS oid, o.number, o.branch_id, o.quantity AS planned, b.component_id, b.quantity AS qty_per,
              COALESCE((SELECT SUM(m.quantity) FROM stock_movements m WHERE m.product_id = b.component_id AND m.warehouse_id = o.warehouse_id),0) AS avail,
              (SELECT sku FROM products WHERE id = b.component_id) AS sku
         FROM production_orders o JOIN product_boms b ON b.product_id = o.product_id
        WHERE o.status = 'draft'`, [], c)) {
      const need = num(r.qtyPer) * num(r.planned);
      if (num(r.avail) < need - 0.0005 && !shortageOrders.has(r.oid)) shortageOrders.set(r.oid, { number: r.number, branchId: r.branchId, firstShort: { sku: r.sku, need, avail: r.avail } });
    }
    for (const [oid, o] of shortageOrders) {
      await notifyUsers(c, { permission: "inventory.update", branchId: o.branchId ?? undefined, type: "production_shortage", severity: "warning",
        title: `Materials shortage for ${o.number}`, titleAr: `نقص خامات للأمر ${o.number}`,
        body: `${o.firstShort.sku}: available ${o.firstShort.avail}, needed ${o.firstShort.need}`, bodyAr: `${o.firstShort.sku}: المتاح ${o.firstShort.avail} والمطلوب ${o.firstShort.need}`,
        link: `/r/production_orders/${oid}`, dedupe: `prod-shortage:${oid}` });
      await push("production_shortage", 1);
    }
    // 13. purchase orders overdue delivery
    for (const po of await q(`SELECT po.id, po.number, po.expected_date, w.branch_id AS wbranch FROM purchase_orders po LEFT JOIN warehouses w ON w.id = po.warehouse_id
        WHERE po.status IN ('approved','sent','partial') AND po.expected_date IS NOT NULL AND po.expected_date < CURRENT_DATE`, [], c)) {
      await notifyUsers(c, { permission: "procurement.update", branchId: po.wbranch ?? undefined, type: "purchase_order_overdue", severity: "warning",
        title: `Purchase order ${po.number} overdue`, titleAr: `أمر الشراء ${po.number} متأخر في التسليم`,
        body: `Expected ${po.expectedDate}`, bodyAr: `كان متوقعًا في ${po.expectedDate}`, link: `/r/purchase_orders/${po.id}`, dedupe: `po-overdue:${po.id}:${day.slice(0, 7)}` });
      await push("purchase_orders_overdue", 1);
    }
    // 14. sent quotations awaiting follow-up
    for (const qt of await q(`SELECT id, number, branch_id FROM quotes WHERE status='sent' AND issue_date < CURRENT_DATE - ($1::int * interval '1 day')`, [quoteFollowDays], c)) {
      await notifyUsers(c, { permission: "sales.update", branchId: qt.branchId ?? undefined, type: "quote_followup", severity: "info",
        title: `Quotation ${qt.number} awaiting follow-up`, titleAr: `عرض السعر ${qt.number} بانتظار المتابعة`,
        link: `/r/quotes/${qt.id}`, dedupe: `quote-followup:${qt.id}:${day.slice(0, 7)}` });
      await push("quotes_followup", 1);
    }
    // 15. pending approvals waiting more than 2 days — notify the current step's approvers
    for (const a of await q(`SELECT id, title, steps, current_step FROM approval_requests WHERE status='pending' AND created_at < now() - interval '2 days'`, [], c)) {
      const steps: any[] = Array.isArray(a.steps) ? a.steps : [];
      const step = steps[num(a.currentStep)] ?? steps[0];
      if (!step) continue;
      await notifyUsers(c, { userIds: step.userId ? [step.userId] : [], roles: step.role ? [step.role] : [], type: "approval_waiting", severity: "warning",
        title: `Approval waiting: ${a.title}`, titleAr: `اعتماد بانتظار قرارك: ${a.title}`,
        link: `/approvals`, dedupe: `approval-age:${a.id}:${day.slice(0, 7)}` });
      await push("approvals_waiting", 1);
    }
    // 16. customer credit: overdue debt and credit-limit usage (branch-scoped finance team)
    for (const cr of await q(
      `SELECT c.id AS cid, c.name, c.credit_limit, i.branch_id AS branch_id,
              SUM(i.total - i.paid_amount) AS outstanding,
              SUM(CASE WHEN i.due_date IS NOT NULL AND i.due_date < CURRENT_DATE THEN i.total - i.paid_amount ELSE 0 END) AS overdue
         FROM invoices i JOIN customers c ON c.id = i.customer_id
        WHERE i.status IN ('issued','partial') AND c.credit_limit > 0
        GROUP BY c.id, i.branch_id
       HAVING SUM(i.total - i.paid_amount) > 0.004`, [], c)) {
      const overdueAmt = num(cr.overdue);
      if (overdueAmt > 0.004) {
        await notifyUsers(c, { permission: "finance.update", branchId: cr.branchId ?? undefined, type: "customer_overdue", severity: "warning",
          title: `Customer overdue debt: ${cr.name}`, titleAr: `عميل عليه مديونية متأخرة: ${cr.name}`,
          body: `Overdue ${overdueAmt.toFixed(2)} of ${num(cr.outstanding).toFixed(2)} outstanding`,
          bodyAr: `المتأخر ${overdueAmt.toFixed(2)} من إجمالي مستحق ${num(cr.outstanding).toFixed(2)}`,
          link: `/customers/${cr.cid}`, dedupe: `cust-overdue:${cr.cid}:${cr.branchId ?? 0}:${day.slice(0, 7)}` });
        await push("customers_overdue", 1);
      }
      if (num(cr.creditLimit) > 0 && num(cr.outstanding) >= 0.9 * num(cr.creditLimit)) {
        await notifyUsers(c, { permission: "finance.update", branchId: cr.branchId ?? undefined, type: "customer_credit", severity: "warning",
          title: `Customer near credit limit: ${cr.name}`, titleAr: `عميل قارب حد الائتمان: ${cr.name}`,
          body: `Outstanding ${num(cr.outstanding).toFixed(2)} of limit ${num(cr.creditLimit).toFixed(2)}`,
          bodyAr: `المستحق ${num(cr.outstanding).toFixed(2)} من حد ${num(cr.creditLimit).toFixed(2)}`,
          link: `/customers/${cr.cid}`, dedupe: `cust-credit:${cr.cid}:${cr.branchId ?? 0}:${day.slice(0, 7)}` });
        await push("customers_credit", 1);
      }
    }
    // 17. vehicle insurance / registration expiring within 30 days (branch-scoped fleet team)
    const day30 = new Date(new Date(`${day}T00:00:00Z`).getTime() + 30 * 864e5).toISOString().slice(0, 10);
    const d10 = (x: any) => (x ? String(x).slice(0, 10) : "");
    for (const v of await q(`SELECT id, plate, insurance_expiry, registration_expiry, branch_id FROM vehicles
        WHERE is_active AND status='active' AND ((insurance_expiry BETWEEN CURRENT_DATE AND CURRENT_DATE + interval '30 days') OR (registration_expiry BETWEEN CURRENT_DATE AND CURRENT_DATE + interval '30 days'))`, [], c)) {
      const ins = d10(v.insuranceExpiry), reg = d10(v.registrationExpiry);
      if (ins && ins >= day && ins <= day30) {
        await notifyUsers(c, { permission: "fleet.update", branchId: v.branchId ?? undefined, type: "vehicle_insurance", severity: "warning",
          title: `Vehicle ${v.plate} insurance expires ${ins}`, titleAr: `تأمين السيارة ${v.plate} ينتهي في ${ins}`,
          link: `/r/vehicles/${v.id}`, dedupe: `veh-ins:${v.id}:${ins}` });
        await push("vehicles_insurance", 1);
      }
      if (reg && reg >= day && reg <= day30) {
        await notifyUsers(c, { permission: "fleet.update", branchId: v.branchId ?? undefined, type: "vehicle_registration", severity: "warning",
          title: `Vehicle ${v.plate} registration expires ${reg}`, titleAr: `ترخيص السيارة ${v.plate} ينتهي في ${reg}`,
          link: `/r/vehicles/${v.id}`, dedupe: `veh-reg:${v.id}:${reg}` });
        await push("vehicles_registration", 1);
      }
    }
    await c.query("UPDATE contracts SET status='expired' WHERE status='active' AND end_date < CURRENT_DATE");
    await c.query("UPDATE quotes SET status='expired' WHERE status IN ('sent','approved') AND valid_until < CURRENT_DATE");
    await c.query(`INSERT INTO settings (key, value) VALUES ('automation_last_run', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(Date.now())]);
  });
  void pool; void q1;
  // Daily automatic backup (piggybacks on automation runs triggered by app activity).
  try {
    const lastB = num(await getSetting("backup_auto_last", 0));
    if (Date.now() - lastB > 24 * 3600_000) {
      const { createBackup } = await import("@/lib/admin-actions");
      const info = await createBackup("auto");
      const retDays = num(await getSetting("backup_retention_days", 30)) || 30;
      const { pruneBackups } = await import("@/lib/admin-actions");
      pruneBackups(retDays);
      await pool.query("INSERT INTO settings (key, value) VALUES ('backup_auto_last', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(Date.now())]);
      counts.backup = 1;
      void info;
    }
  } catch (e) {
    console.error("[automation] auto-backup failed:", e instanceof Error ? e.message : String(e));
  }
  return { ok: true, counts };
}

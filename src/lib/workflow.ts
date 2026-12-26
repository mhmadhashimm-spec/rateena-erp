import type { PoolClient } from "pg";
import { q, q1, num, r2, today } from "@/lib/sql";
import { ApiError } from "@/lib/auth";
import { bad, nextNumber, notifyUsers, postEntry } from "@/lib/posting";

interface Appr {
  table: string; amt: string; label: string; from: string[]; pending: string; ok: string; no: string; perm: string; link: string; en: string; ar: string;
}
export const APPROVABLE: Record<string, Appr> = {
  purchase_order: { table: "purchase_orders", amt: "total", label: "number", from: ["draft", "rejected"], pending: "pending_approval", ok: "approved", no: "rejected", perm: "procurement.update", link: "/r/purchase_orders/", en: "Purchase order", ar: "أمر شراء" },
  purchase_request: { table: "purchase_requests", amt: "total", label: "number", from: ["draft", "rejected"], pending: "pending_approval", ok: "approved", no: "rejected", perm: "procurement.update", link: "/r/purchase_requests/", en: "Purchase request", ar: "طلب شراء" },
  expense: { table: "expenses", amt: "amount + tax_amount", label: "number", from: ["draft", "rejected"], pending: "pending_approval", ok: "approved", no: "rejected", perm: "finance.update", link: "/r/expenses/", en: "Expense", ar: "مصروف" },
  leave_request: { table: "leave_requests", amt: "0", label: "id::text", from: ["draft", "rejected"], pending: "pending_approval", ok: "approved", no: "rejected", perm: "hr.update", link: "/r/leave_requests", en: "Leave request", ar: "طلب إجازة" },
  quote: { table: "quotes", amt: "total", label: "number", from: ["draft", "rejected"], pending: "pending_approval", ok: "approved", no: "rejected", perm: "sales.update", link: "/r/quotes/", en: "Quotation", ar: "عرض سعر" },
  payroll_run: { table: "payroll_runs", amt: "total_net", label: "period", from: ["draft"], pending: "pending_approval", ok: "approved", no: "draft", perm: "hr.update", link: "/hr/payroll", en: "Payroll", ar: "مسير رواتب" },
  commission: { table: "commissions", amt: "amount", label: "id::text", from: ["pending"], pending: "pending", ok: "approved", no: "pending", perm: "sales.update", link: "/r/commissions", en: "Commission", ar: "عمولة" },
};

type Step = { role?: string; userId?: number; label?: string };

async function applyOutcome(c: PoolClient, type: string, id: number, approved: boolean, userId: number) {
  const a = APPROVABLE[type];
  await c.query(`UPDATE ${a.table} SET status=$1 WHERE id=$2`, [approved ? a.ok : a.no, id]);
  if (approved && type === "expense") await postExpense(c, id, userId);
}

export async function postExpense(c: PoolClient, id: number, userId: number | null) {
  const e = await q1("SELECT * FROM expenses WHERE id=$1 FOR UPDATE", [id], c);
  if (!e || e.journalEntryId) return;
  const amount = num(e.amount), tax = num(e.taxAmount);
  const je = await postEntry(c, {
    date: e.expenseDate, description: `Expense ${e.number}: ${e.description}`, sourceType: "expense", sourceId: id, userId,
    lines: [
      { account: e.accountId, debit: amount, projectId: e.projectId, costCenterId: e.costCenterId, description: e.description },
      { account: "vat_in", debit: tax },
      { account: e.paidFromAccountId, credit: r2(amount + tax), projectId: e.projectId },
    ],
  });
  await c.query("UPDATE expenses SET journal_entry_id=$1, status='paid' WHERE id=$2", [je, id]);
}

async function notifyStep(c: PoolClient, step: Step, title: string, titleAr: string, reqId: number, requestedBy: number | null) {
  await notifyUsers(c, {
    userIds: step.userId ? [step.userId] : [], roles: step.role ? [step.role, "super_admin", "owner"] : ["super_admin"], type: "approval", severity: "warning",
    title: `Approval required: ${title}`, titleAr: `مطلوب اعتماد: ${titleAr}`, link: "/approvals", dedupe: `approval:${reqId}:${Date.now()}`,
  });
  void requestedBy;
}

export async function submitForApproval(c: PoolClient, type: string, id: number, user: { id: number; name: string }) {
  const a = APPROVABLE[type];
  if (!a) throw bad("This record type does not support approvals");
  const row = await q1(`SELECT status, ${a.amt} AS amount, ${a.label} AS label FROM ${a.table} WHERE id=$1 FOR UPDATE`, [id], c);
  if (!row) throw new ApiError(404, "Record not found");
  if (!a.from.includes(row.status)) throw bad(`Cannot submit a record in status '${row.status}'`);
  const dup = await q1("SELECT id FROM approval_requests WHERE entity_type=$1 AND entity_id=$2 AND status='pending'", [type, id], c);
  if (dup) throw bad("An approval request is already pending for this record");
  if (type === "expense") {
    const x = await q1("SELECT amount FROM expenses WHERE id=$1", [id], c);
    if (!(num(x.amount) > 0)) throw bad("Expense amount must be greater than zero");
  }
  const amount = num(row.amount);
  const flow = await q1("SELECT * FROM approval_flows WHERE entity_type=$1 AND is_active AND min_amount <= $2 ORDER BY min_amount DESC, id DESC LIMIT 1", [type, amount], c);
  if (!flow || !(flow.steps as Step[]).length) {
    await applyOutcome(c, type, id, true, user.id);
    return { status: "approved", auto: true };
  }
  const title = `${a.en} ${row.label}`;
  const req = await q1(
    `INSERT INTO approval_requests (entity_type, entity_id, title, amount, requested_by, steps) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [type, id, title, amount, user.id, JSON.stringify(flow.steps)], c);
  if (a.pending !== row.status) await c.query(`UPDATE ${a.table} SET status=$1 WHERE id=$2`, [a.pending, id]);
  await notifyStep(c, flow.steps[0], title, `${a.ar} ${row.label}`, req.id, user.id);
  return { status: "pending", requestId: req.id };
}

export async function decide(c: PoolClient, requestId: number, user: { id: number; name: string; roleKey: string }, approve: boolean, comment?: string) {
  const r = await q1("SELECT * FROM approval_requests WHERE id=$1 FOR UPDATE", [requestId], c);
  if (!r) throw new ApiError(404, "Request not found");
  if (r.status !== "pending") throw bad("This request has already been decided");
  const steps: Step[] = r.steps;
  const step = steps[r.currentStep];
  const privileged = ["super_admin", "owner"].includes(user.roleKey);
  const authorized = privileged || step?.role === user.roleKey || step?.userId === user.id;
  if (!authorized) throw new ApiError(403, "You are not an approver for this step", "forbidden");
  if (r.requestedBy === user.id && !privileged) throw new ApiError(403, "You cannot approve your own request", "forbidden");
  const history = [...(r.history as unknown[]), { step: r.currentStep, label: step?.label, userId: user.id, name: user.name, decision: approve ? "approved" : "rejected", comment: comment ?? null, at: new Date().toISOString() }];
  const a = APPROVABLE[r.entityType];
  const title = r.title as string;
  if (!approve) {
    await c.query("UPDATE approval_requests SET status='rejected', history=$1, decided_at=now() WHERE id=$2", [JSON.stringify(history), requestId]);
    await applyOutcome(c, r.entityType, r.entityId, false, user.id);
  } else if (r.currentStep + 1 < steps.length) {
    await c.query("UPDATE approval_requests SET current_step=current_step+1, history=$1 WHERE id=$2", [JSON.stringify(history), requestId]);
    await notifyStep(c, steps[r.currentStep + 1], title, a?.ar ?? title, requestId, r.requestedBy);
    return { status: "pending", step: r.currentStep + 1 };
  } else {
    await c.query("UPDATE approval_requests SET status='approved', history=$1, decided_at=now() WHERE id=$2", [JSON.stringify(history), requestId]);
    await applyOutcome(c, r.entityType, r.entityId, true, user.id);
  }
  if (r.requestedBy) {
    await notifyUsers(c, {
      userIds: [r.requestedBy], type: "approval_result", severity: approve ? "info" : "warning",
      title: `${title} was ${approve ? "approved" : "rejected"}`, titleAr: `${title} — ${approve ? "تم الاعتماد" : "تم الرفض"}`,
      body: comment, bodyAr: comment, link: (a?.link ?? "/approvals") + (a?.link.endsWith("/") ? r.entityId : ""), dedupe: `approval-result:${requestId}`,
    });
  }
  return { status: approve ? "approved" : "rejected" };
}

export async function pendingForUser(user: { id: number; roleKey: string }) {
  const rows = await q("SELECT * FROM approval_requests WHERE status='pending' ORDER BY created_at");
  const privileged = ["super_admin", "owner"].includes(user.roleKey);
  return rows.filter((r: any) => {
    const s = r.steps[r.currentStep];
    return privileged || s?.role === user.roleKey || s?.userId === user.id;
  });
}
void nextNumber; void today;

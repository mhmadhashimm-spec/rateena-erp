import { route } from "@/lib/api";
import { ApiError, audit, can } from "@/lib/auth";
import { ACTIONS } from "@/lib/actions";
import { tx } from "@/lib/sql";
import { pool } from "@/db";

export const dynamic = "force-dynamic";

const APPROVAL_RES: Record<string, string> = { purchase_order: "purchase_orders", purchase_request: "purchase_requests", expense: "expenses", leave_request: "leave_requests", quote: "quotes", payroll_run: "payroll_runs", commission: "commissions" };
function auditTarget(action: string, b: any): { entity: string; id: unknown } {
  const g = action.split(".")[0];
  switch (action) {
    case "invoice.issue": case "invoice.void": return { entity: "invoices", id: b.id };
    case "quote.convert": return { entity: "quotes", id: b.id };
    case "order.toInvoice": return { entity: "sales_orders", id: b.id };
    case "po.receive": return { entity: "purchase_orders", id: b.orderId };
    case "po.fromRequest": return { entity: "purchase_requests", id: b.requestId };
    case "supplierInvoice.post": return { entity: "supplier_invoices", id: b.id };
    case "supplierQuote.select": return { entity: "supplier_quotes", id: b.id };
    case "payment.record": return b.invoiceId ? { entity: "invoices", id: b.invoiceId } : { entity: "supplier_invoices", id: b.supplierInvoiceId };
    case "lead.convert": return { entity: "leads", id: b.id };
    case "maintenance.part": return { entity: "maintenance_requests", id: b.id };
    case "approval.submit": return { entity: APPROVAL_RES[b.entityType] ?? action, id: b.id };
    case "doc.transition": return { entity: b.resource, id: b.id };
    case "doc.saveLines": return { entity: ({ sales: { quote: "quotes", order: "sales_orders", invoice: "invoices" }, purchase: { request: "purchase_requests", quote: "supplier_quotes", order: "purchase_orders" } } as any)[b.kind]?.[b.docType] ?? action, id: b.docId };
  }
  if (g === "visit") return { entity: "field_visits", id: b.id };
  if (g === "project") return { entity: "projects", id: b.projectId ?? b.id };
  return { entity: action, id: b.id ?? null };
}

export const POST = route(async ({ params, body, user, ip }) => {
  const a = ACTIONS[params.action];
  if (!a) throw new ApiError(404, "Unknown action");
  const perm = typeof a.perm === "function" ? a.perm(body ?? {}) : a.perm;
  if (perm && !can(user, perm)) throw new ApiError(403, "You do not have permission: " + perm, "forbidden");
  const x = { user, body: body ?? {}, ip };
  const res = a.notx ? await a.run({ ...x, c: pool as never }) : await tx((c) => a.run({ ...x, c }));
  const quiet = ["notification.read", "prefs.save", "automation.run", "attendance.punch"].includes(params.action);
  if (!quiet) {
    const safe = { ...(body ?? {}) };
    delete safe.password; delete safe.current; delete safe.config;
    const tg = auditTarget(params.action, body ?? {});
    await audit(user, "post", tg.entity, (tg.id as any) ?? null, `Action ${params.action}`, safe, undefined, ip).catch(() => {});
  }
  return res ?? { ok: true };
});

import { route, ApiError } from "@/lib/api";
import { q, q1, num, r2, today } from "@/lib/sql";
import { can } from "@/lib/auth";
import { scopedBranchId, type BranchUser } from "@/lib/branch";

export const dynamic = "force-dynamic";

/**
 * Customer statement (دفتر العميل): chronological ledger of issued invoices
 * (debit) and received payments (credit) with a running balance, opening
 * balance for the period, and totals + overdue/credit summary.
 * Branch-scoped users only see their own branch's invoices.
 */
export const GET = route(async ({ req, user }) => {
  if (!can(user, "finance.read") && !can(user, "sales.read") && !can(user, "crm.read")) {
    throw new ApiError(403, "No access to customer statements", "forbidden");
  }
  const sp = req.nextUrl.searchParams;
  const customerId = parseInt(sp.get("customerId") ?? "", 10);
  if (!Number.isFinite(customerId)) throw new ApiError(400, "customerId is required");
  const from = sp.get("from") || null;
  const to = sp.get("to") || null;
  const cust = await q1("SELECT id, code, name, credit_limit, credit_days, branch_id FROM customers WHERE id=$1", [customerId]);
  if (!cust) throw new ApiError(404, "Customer not found");
  const sb = scopedBranchId(user as BranchUser);
  const branchF = sb != null ? ` AND branch_id = ${sb}` : "";

  const invRows = await q(
    `SELECT issue_date AS date, number AS ref, total AS debit, paid_amount, due_date, id
       FROM invoices WHERE customer_id=$1 AND status NOT IN ('draft','void')${branchF}
        AND ($2::date IS NULL OR issue_date >= $2) AND ($3::date IS NULL OR issue_date <= $3)
      ORDER BY issue_date, id`, [customerId, from, to]);
  const payBranchF = sb != null ? ` AND invoice_id IN (SELECT id FROM invoices WHERE branch_id = ${sb})` : "";
  const payRows = await q(
    `SELECT payment_date AS date, number AS ref, amount AS credit, invoice_id
       FROM payments WHERE customer_id=$1 AND direction='in' AND status='posted'${payBranchF}
        AND ($2::date IS NULL OR payment_date >= $2) AND ($3::date IS NULL OR payment_date <= $3)
      ORDER BY payment_date, id`, [customerId, from, to]);

  let opening = 0;
  if (from) {
    const o = await q1(
      `SELECT (SELECT COALESCE(SUM(total),0) FROM invoices WHERE customer_id=$1 AND status NOT IN ('draft','void')${branchF} AND issue_date < $2)
            - (SELECT COALESCE(SUM(amount),0) FROM payments WHERE customer_id=$1 AND direction='in' AND status='posted'${payBranchF} AND payment_date < $2) AS b`,
      [customerId, from]);
    opening = r2(num(o?.b));
  }

  const merged = [
    ...invRows.map((r: any) => ({ date: r.date, ref: r.ref, kind: "invoice", debit: r2(num(r.debit)), credit: 0, linkId: r.id })),
    ...payRows.map((r: any) => ({ date: r.date, ref: r.ref, kind: "payment", debit: 0, credit: r2(num(r.credit)), linkId: r.invoiceId })),
  ].sort((a, b) => (String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : 0));

  let bal = opening;
  const entries = merged.map((e) => { bal = r2(bal + e.debit - e.credit); return { ...e, balance: bal }; });

  const invoiced = r2(invRows.reduce((s: number, r: any) => s + num(r.debit), 0));
  const paid = r2(payRows.reduce((s: number, r: any) => s + num(r.credit), 0));
  const sum = await q1(
    `SELECT COALESCE(SUM(total-paid_amount),0) AS outstanding,
            COALESCE(SUM(CASE WHEN due_date IS NOT NULL AND due_date < $2 THEN total-paid_amount ELSE 0 END),0) AS overdue
       FROM invoices WHERE customer_id=$1 AND status IN ('issued','partial')${branchF}`, [customerId, today()]);
  return {
    customer: { id: cust.id, code: cust.code, name: cust.name, creditLimit: num(cust.creditLimit ?? cust.credit_limit), creditDays: num(cust.creditDays ?? cust.credit_days) },
    from, to, opening, entries,
    totals: { invoiced, paid, outstanding: r2(num(sum?.outstanding)), overdue: r2(num(sum?.overdue)) },
  };
});

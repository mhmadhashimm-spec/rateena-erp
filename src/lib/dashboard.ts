import { q, q1, num, r2 } from "@/lib/sql";
import { scopedBranchId, type BranchUser } from "@/lib/branch";

const J = `FROM journal_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id`;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function getDashboard(days: number, user?: BranchUser | null) {
  // Branch-bound users only ever see their own branch's documents.
  const sb = user ? scopedBranchId(user) : null;
  const B = (col: string) => (sb != null ? ` AND ${col} = ${sb}` : "");
  const custScope = sb != null ? ` AND customer_id IN (SELECT id FROM customers WHERE branch_id IS NULL OR branch_id = ${sb})` : "";
  const whIn = (col: string) => (sb != null ? ` AND ${col} IN (SELECT id FROM warehouses WHERE branch_id IS NULL OR branch_id = ${sb})` : "");
  const whOn = sb != null ? ` AND m.warehouse_id IN (SELECT id FROM warehouses WHERE branch_id IS NULL OR branch_id = ${sb})` : "";
  const empScope = sb != null ? ` AND EXISTS (SELECT 1 FROM users uu WHERE uu.id = employees.user_id AND (uu.branch_id IS NULL OR uu.branch_id = ${sb}))` : "";
  const to = new Date(); const from = new Date(to.getTime() - (days - 1) * 86400000);
  const pTo = new Date(from.getTime() - 86400000); const pFrom = new Date(pTo.getTime() - (days - 1) * 86400000);
  const pl = async (a: Date, b: Date) => {
    const r = await q1(`SELECT COALESCE(SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit END),0) AS rev, COALESCE(SUM(CASE WHEN a.type='expense' THEN l.debit-l.credit END),0) AS exp,
       COALESCE(SUM(CASE WHEN a.sys_key='cogs' THEN l.debit-l.credit END),0) AS cogs ${J} WHERE e.entry_date BETWEEN $1 AND $2`, [iso(a), iso(b)]);
    return { rev: num(r.rev), exp: num(r.exp), cogs: num(r.cogs) };
  };
  const cur = await pl(from, to), prev = await pl(pFrom, pTo);
  const one = async (sql: string, p: unknown[] = []) => num((await q1(sql, p))?.v);
  const orders = async (a: Date, b: Date) => q1(`SELECT COUNT(*)::int AS n, COALESCE(SUM(total),0) AS v FROM sales_orders WHERE status <> 'cancelled' AND order_date BETWEEN $1 AND $2${B("branch_id")}`, [iso(a), iso(b)]);
  const oc = await orders(from, to), op = await orders(pFrom, pTo);
  const quotes = await q1(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE status IN ('converted','accepted'))::int AS won FROM quotes WHERE issue_date BETWEEN $1 AND $2${B("branch_id")}`, [iso(from), iso(to)]);

  const kpi = {
    revenue: { cur: cur.rev, prev: prev.rev }, expenses: { cur: cur.exp, prev: prev.exp }, profit: { cur: cur.rev - cur.exp, prev: prev.rev - prev.exp },
    orders: { cur: oc.n, prev: op.n }, ordersValue: { cur: num(oc.v), prev: num(op.v) },
    cash: await one(`SELECT COALESCE(SUM(l.debit-l.credit),0) AS v ${J} WHERE a.subtype IN ('cash','bank')`),
    ar: await one(`SELECT COALESCE(SUM(total-paid_amount),0) AS v FROM invoices WHERE status IN ('issued','partial')${B("branch_id")}`),
    ap: await one("SELECT COALESCE(SUM(total-paid_amount),0) AS v FROM supplier_invoices WHERE status IN ('posted','partial')"),
    overdueAr: await one(`SELECT COALESCE(SUM(total-paid_amount),0) AS v FROM invoices WHERE status IN ('issued','partial') AND due_date < CURRENT_DATE${B("branch_id")}`),
    inventoryValue: await one(`SELECT COALESCE(SUM(m.quantity * p.cost_price),0) AS v FROM stock_movements m JOIN products p ON p.id=m.product_id WHERE 1=1${whIn("m.warehouse_id")}`),
    lowStock: await one(`SELECT COUNT(*) AS v FROM (SELECT p.id FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id${whOn} WHERE p.is_active AND p.reorder_level>0 GROUP BY p.id HAVING COALESCE(SUM(m.quantity),0) <= p.reorder_level) x`),
    activeProjects: await one(`SELECT COUNT(*) AS v FROM projects WHERE status NOT IN ('delivered','cancelled')${custScope}`),
    completedProjects: await one(`SELECT COUNT(*) AS v FROM projects WHERE status='delivered'${custScope}`),
    lateProjects: await one(`SELECT COUNT(*) AS v FROM projects WHERE status NOT IN ('delivered','cancelled') AND end_date < CURRENT_DATE${custScope}`),
    avgProgress: await one(`SELECT COALESCE(ROUND(AVG(progress)),0) AS v FROM projects WHERE status NOT IN ('delivered','cancelled')${custScope}`),
    installedKw: await one(`SELECT COALESCE(SUM(capacity_kw),0) AS v FROM projects WHERE status='delivered'${custScope}`),
    pendingApprovals: await one("SELECT COUNT(*) AS v FROM approval_requests WHERE status='pending'"),
    openTickets: await one("SELECT COUNT(*) AS v FROM tickets WHERE status IN ('open','in_progress')"),
    openMaintenance: await one("SELECT COUNT(*) AS v FROM maintenance_requests WHERE status IN ('open','assigned','in_progress')"),
    overdueTasks: await one("SELECT COUNT(*) AS v FROM tasks WHERE status<>'done' AND due_date < CURRENT_DATE"),
    openLeads: await one("SELECT COUNT(*) AS v FROM leads WHERE stage NOT IN ('won','lost')"),
    pipelineValue: await one("SELECT COALESCE(SUM(estimated_value),0) AS v FROM leads WHERE stage NOT IN ('won','lost')"),
    grossMargin: cur.rev ? r2(((cur.rev - cur.cogs) / cur.rev) * 100) : 0,
    quoteConversion: quotes.n ? r2((quotes.won / quotes.n) * 100) : 0,
    employees: await one(`SELECT COUNT(*) AS v FROM employees WHERE status='active'${empScope}`),
  };

  const monthly = await q(
    `WITH months AS (SELECT to_char(date_trunc('month', CURRENT_DATE) - (n || ' month')::interval, 'YYYY-MM') AS month FROM generate_series(0,5) n)
     SELECT m.month, COALESCE(SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit END),0) AS revenue, COALESCE(SUM(CASE WHEN a.type='expense' THEN l.debit-l.credit END),0) AS expenses
       FROM months m LEFT JOIN journal_entries e ON to_char(e.entry_date,'YYYY-MM')=m.month LEFT JOIN journal_lines l ON l.entry_id=e.id LEFT JOIN accounts a ON a.id=l.account_id GROUP BY m.month ORDER BY m.month`);
  const cashflow = await q(
    `WITH months AS (SELECT to_char(date_trunc('month', CURRENT_DATE) - (n || ' month')::interval, 'YYYY-MM') AS month FROM generate_series(0,5) n)
     SELECT m.month, COALESCE(SUM(CASE WHEN a.subtype IN ('cash','bank') THEN l.debit END),0) AS inflow, COALESCE(SUM(CASE WHEN a.subtype IN ('cash','bank') THEN l.credit END),0) AS outflow
       FROM months m LEFT JOIN journal_entries e ON to_char(e.entry_date,'YYYY-MM')=m.month LEFT JOIN journal_lines l ON l.entry_id=e.id LEFT JOIN accounts a ON a.id=l.account_id GROUP BY m.month ORDER BY m.month`);
  const projectsByStatus = await q(`SELECT status AS label, COUNT(*)::int AS value FROM projects WHERE 1=1${custScope} GROUP BY status ORDER BY value DESC`);
  const leadsByStage = await q("SELECT stage AS label, COUNT(*)::int AS value FROM leads GROUP BY stage ORDER BY value DESC");
  const stockByCategory = await q(`SELECT p.category AS label, SUM(m.quantity*p.cost_price) AS value FROM stock_movements m JOIN products p ON p.id=m.product_id WHERE 1=1${whIn("m.warehouse_id")} GROUP BY p.category HAVING SUM(m.quantity*p.cost_price) > 0 ORDER BY value DESC`);
  const staff = await q(
    `SELECT u.name, COALESCE((SELECT SUM(i.subtotal-i.discount_amount) FROM invoices i WHERE i.sales_rep_id=u.id AND i.status IN ('issued','partial','paid') AND i.issue_date BETWEEN $1 AND $2${B("i.branch_id")}),0) AS revenue,
            (SELECT COUNT(*)::int FROM tasks t WHERE t.assignee_id=u.id AND t.status='done') AS tasks_done,
            (SELECT COUNT(*)::int FROM tasks t WHERE t.assignee_id=u.id AND t.status<>'done') AS tasks_open
       FROM users u WHERE u.is_active${sb != null ? ` AND (u.branch_id IS NULL OR u.branch_id = ${sb})` : ""} ORDER BY revenue DESC, tasks_done DESC LIMIT 8`, [iso(from), iso(to)]);
  const lateProjects = await q(`SELECT id, code, name, end_date, progress FROM projects WHERE status NOT IN ('delivered','cancelled') AND end_date < CURRENT_DATE${custScope} ORDER BY end_date LIMIT 6`);
  const urgentTasks = await q("SELECT t.id, t.title, t.due_date, t.priority, u.name AS assignee FROM tasks t LEFT JOIN users u ON u.id=t.assignee_id WHERE t.status<>'done' AND t.due_date <= CURRENT_DATE + interval '3 days' ORDER BY t.due_date LIMIT 6");
  // Billing cards (Daftra-style): latest invoices, overdue/due-soon, latest payments, low-stock list.
  const latestInvoices = await q(`SELECT i.id, i.number, i.status, i.total, i.paid_amount, i.issue_date, i.due_date, c.name AS customer
    FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id
    WHERE i.status IN ('issued','partial','paid')${B("i.branch_id")} ORDER BY i.issue_date DESC, i.id DESC LIMIT 6`);
  const dueInvoices = await q(`SELECT i.id, i.number, i.status, i.total, i.paid_amount, i.due_date, c.name AS customer
    FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id
    WHERE i.status IN ('issued','partial') AND i.total > i.paid_amount AND i.due_date <= CURRENT_DATE + interval '7 days'${B("i.branch_id")}
    ORDER BY i.due_date ASC LIMIT 6`);
  const latestPayments = await q(`SELECT p.id, p.number, p.direction, p.amount, p.method, p.payment_date, c.name AS customer, s.name AS supplier, inv.number AS invoice_number
    FROM payments p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN invoices inv ON inv.id=p.invoice_id
    WHERE p.status='posted'${sb != null ? ` AND (p.invoice_id IS NULL OR EXISTS (SELECT 1 FROM invoices ivx WHERE ivx.id=p.invoice_id AND ivx.branch_id${""} = ${sb}))` : ""} ORDER BY p.payment_date DESC, p.id DESC LIMIT 6`);
  const lowStockItems = await q(`SELECT p.id, p.sku, p.name, p.reorder_level, COALESCE(SUM(m.quantity),0) AS qty
    FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id${whOn}
    WHERE p.is_active AND p.reorder_level > 0 GROUP BY p.id, p.sku, p.name, p.reorder_level
    HAVING COALESCE(SUM(m.quantity),0) <= p.reorder_level ORDER BY qty ASC LIMIT 10`);
  return { period: { from: iso(from), to: iso(to), days }, kpi, charts: { monthly, cashflow, projectsByStatus, leadsByStage, stockByCategory }, staff, lateProjects, urgentTasks, latestInvoices, dueInvoices, latestPayments, lowStockItems };
}

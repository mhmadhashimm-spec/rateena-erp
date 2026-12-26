import { route } from "@/lib/api";
import { q, q1, num, r2, today } from "@/lib/sql";
import { bad } from "@/lib/posting";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const id = parseInt(sp.get("accountId") ?? "", 10);
  if (!Number.isFinite(id)) throw bad("Select an account");
  const from = sp.get("from") || today().slice(0, 4) + "-01-01", to = sp.get("to") || today();
  const acc = await q1("SELECT id, code, name, name_ar, type, subtype FROM accounts WHERE id=$1", [id]);
  const debitNature = ["asset", "expense"].includes(acc.type);
  const open = await q1("SELECT COALESCE(SUM(l.debit-l.credit),0) AS b FROM journal_lines l JOIN journal_entries e ON e.id=l.entry_id WHERE l.account_id=$1 AND e.entry_date < $2", [id, from]);
  const rows = await q(`SELECT l.id, e.entry_date, e.number, e.description, l.description AS line_description, l.debit, l.credit, l.reconciled, e.source_type, p.code AS project
      FROM journal_lines l JOIN journal_entries e ON e.id=l.entry_id LEFT JOIN projects p ON p.id=l.project_id WHERE l.account_id=$1 AND e.entry_date BETWEEN $2 AND $3 ORDER BY e.entry_date, e.id, l.id`, [id, from, to]);
  let run = num(open.b);
  for (const r of rows) { run += num(r.debit) - num(r.credit); r.balance = r2(debitNature ? run : -run); }
  return { account: acc, opening: r2(debitNature ? num(open.b) : -num(open.b)), rows, closing: r2(debitNature ? run : -run), from, to };
}, { perm: "finance.read" });

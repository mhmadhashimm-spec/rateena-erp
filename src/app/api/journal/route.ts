import { route } from "@/lib/api";
import { q, q1, num } from "@/lib/sql";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const p: unknown[] = []; const where: string[] = [];
  const add = (v: unknown) => { p.push(v); return `$${p.length}`; };
  if (sp.get("q")) { const x = add(`%${sp.get("q")}%`); where.push(`(e.number ILIKE ${x} OR e.description ILIKE ${x})`); }
  if (sp.get("from")) where.push(`e.entry_date >= ${add(sp.get("from"))}`);
  if (sp.get("to")) where.push(`e.entry_date <= ${add(sp.get("to"))}`);
  if (sp.get("source")) where.push(sp.get("source") === "manual" ? "e.source_type IS NULL" : `e.source_type = ${add(sp.get("source"))}`);
  const w = where.length ? "WHERE " + where.join(" AND ") : "";
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const total = await q1(`SELECT COUNT(*) AS n FROM journal_entries e ${w}`, p);
  const rows = await q(`SELECT e.id, e.number, e.entry_date, e.description, e.source_type, e.status, e.reversal_of,
      (SELECT COALESCE(SUM(debit),0) FROM journal_lines WHERE entry_id=e.id) AS total,
      (SELECT jsonb_agg(jsonb_build_object('account', a.code || ' ' || a.name, 'accountAr', a.code || ' ' || a.name_ar, 'debit', l.debit, 'credit', l.credit) ORDER BY l.id) FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE l.entry_id=e.id) AS lines
    FROM journal_entries e ${w} ORDER BY e.entry_date DESC, e.id DESC LIMIT 25 OFFSET ${(page - 1) * 25}`, p);
  return { rows, total: num(total.n), page };
}, { perm: "finance.read" });

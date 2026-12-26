import { guard } from "@/lib/page";
import { q } from "@/lib/sql";
import { Forbidden } from "@/components/Forbidden";
import { CashPage } from "@/components/FinancePages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("finance.read");
  if (!ok) return <Forbidden />;
  const accounts = await q(`SELECT a.id, a.code, a.name, a.name_ar, a.subtype, COALESCE(SUM(l.debit-l.credit),0) AS balance, COUNT(l.id) FILTER (WHERE NOT l.reconciled)::int AS unreconciled
    FROM accounts a LEFT JOIN journal_lines l ON l.account_id=a.id WHERE a.subtype IN ('cash','bank') AND a.is_active GROUP BY a.id ORDER BY a.code`);
  return <CashPage accounts={accounts} />;
}

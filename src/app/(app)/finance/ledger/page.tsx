import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { LedgerPage } from "@/components/FinancePages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("finance.read");
  if (!ok) return <Forbidden />;
  return <LedgerPage />;
}

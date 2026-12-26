import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { JournalPage } from "@/components/FinancePages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("finance.read");
  if (!ok) return <Forbidden />;
  return <JournalPage />;
}

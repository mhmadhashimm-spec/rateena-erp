import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { StockBalances } from "@/components/InventoryPages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("inventory.read");
  if (!ok) return <Forbidden />;
  return <StockBalances />;
}

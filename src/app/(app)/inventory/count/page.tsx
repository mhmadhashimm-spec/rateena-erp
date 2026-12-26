import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { StockCount } from "@/components/InventoryPages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("inventory.update");
  if (!ok) return <Forbidden />;
  return <StockCount />;
}

import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { QuickSale } from "@/components/QuickSale";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { ok } = await guard("sales.create");
  if (!ok) return <Forbidden />;
  return <QuickSale />;
}

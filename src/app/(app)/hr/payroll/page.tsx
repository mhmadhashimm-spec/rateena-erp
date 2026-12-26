import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { PayrollPage } from "@/components/HrPages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("hr.read");
  if (!ok) return <Forbidden />;
  return <PayrollPage />;
}

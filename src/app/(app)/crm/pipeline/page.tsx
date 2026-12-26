import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { CrmPipeline } from "@/components/CrmPipeline";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("crm.read");
  if (!ok) return <Forbidden />;
  return <CrmPipeline />;
}

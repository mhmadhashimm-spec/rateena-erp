import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { IntegrationsPage } from "@/components/AdminPages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("admin.read");
  if (!ok) return <Forbidden />;
  return <IntegrationsPage />;
}

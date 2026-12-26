import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { ApprovalsPage } from "@/components/MiscPages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("approvals.read");
  if (!ok) return <Forbidden />;
  return <ApprovalsPage />;
}

import { notFound } from "next/navigation";
import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { CustomerStatement } from "@/components/CustomerStatement";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = parseInt(id, 10);
  if (!Number.isFinite(n)) notFound();
  const { user } = await guard();
  const { can } = await import("@/lib/auth");
  if (!can(user, "finance.read") && !can(user, "sales.read") && !can(user, "crm.read")) return <Forbidden />;
  return <CustomerStatement id={n} />;
}

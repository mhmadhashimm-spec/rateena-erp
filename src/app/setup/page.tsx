import { redirect } from "next/navigation";
import { q1 } from "@/lib/sql";
import { SetupForm } from "@/components/AuthForms";

export const dynamic = "force-dynamic";
export default async function SetupPage() {
  const n = await q1("SELECT COUNT(*)::int AS n FROM users");
  if (n.n > 0) redirect("/login");
  return <SetupForm />;
}

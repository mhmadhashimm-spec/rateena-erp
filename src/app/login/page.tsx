import { redirect } from "next/navigation";
import { q1 } from "@/lib/sql";
import { getCurrentUser } from "@/lib/auth";
import { LoginForm } from "@/components/AuthForms";

export const dynamic = "force-dynamic";
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/dashboard");
  const n = await q1("SELECT COUNT(*)::int AS n FROM users");
  if (n.n === 0) redirect("/setup");
  const { error } = await searchParams;
  return <LoginForm error={error} />;
}

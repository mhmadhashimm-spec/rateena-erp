import { guard } from "@/lib/page";
import { getSettings } from "@/lib/auth";
import { Forbidden } from "@/components/Forbidden";
import { SettingsPage } from "@/components/AdminPages";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok } = await guard("admin.read");
  if (!ok) return <Forbidden />;
  return <SettingsPage initial={await getSettings()} />;
}

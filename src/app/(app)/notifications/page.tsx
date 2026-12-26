import { guard } from "@/lib/page";
import { NotificationsPage } from "@/components/MiscPages";

export const dynamic = "force-dynamic";
export default async function Page() {
  await guard();
  return <NotificationsPage />;
}

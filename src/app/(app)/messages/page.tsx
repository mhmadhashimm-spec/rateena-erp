import { guard } from "@/lib/page";
import { MessagesPage } from "@/components/MessagesPage";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await guard();
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "";
  return <MessagesPage initialTab={tab === "broadcasts" ? "broadcasts" : "dm"} />;
}

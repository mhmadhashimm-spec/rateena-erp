import { notFound } from "next/navigation";
import { guard } from "@/lib/page";
import { RES, resPerm } from "@/lib/resources";
import { ResourceList } from "@/components/ResourceList";
import { PageHeader } from "@/components/ui";
import { Forbidden } from "@/components/Forbidden";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: Promise<Record<string, string>> }) {
  const { resource } = await params;
  const r = RES[resource];
  if (!r) notFound();
  const { ok, lang } = await guard(resPerm(r, "read"));
  if (!ok) return <Forbidden />;
  const sp = await searchParams;
  const initial: Record<string, string> = {};
  for (const f of r.fields) if (typeof sp[f.k] === "string") initial[f.k] = sp[f.k];
  return (
    <>
      <PageHeader eyebrow={lang === "ar" ? "إدارة أعمالك" : "Business management"} title={r.title[lang === "ar" ? 1 : 0]} />
      <ResourceList resource={resource} initialFilters={initial} />
    </>
  );
}

import { notFound } from "next/navigation";
import { guard } from "@/lib/page";
import { RES, resPerm } from "@/lib/resources";
import { Forbidden } from "@/components/Forbidden";
import { GenericDetail } from "@/components/GenericDetail";
import { DocDetail } from "@/components/DocDetail";
import { ProjectDetail } from "@/components/ProjectDetail";
import { VisitDetail } from "@/components/VisitDetail";
import { ProductionDetail } from "@/components/ProductionDetail";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ resource: string; id: string }> }) {
  const { resource, id } = await params;
  const r = RES[resource];
  const n = parseInt(id, 10);
  if (!r || !Number.isFinite(n) || !r.detail || r.detail === "none") notFound();
  const { ok } = await guard(resPerm(r, "read"));
  if (!ok) return <Forbidden />;
  switch (r.detail) {
    case "salesdoc": return <DocDetail kind="sales" resource={resource} id={n} />;
    case "purchasedoc": return <DocDetail kind="purchase" resource={resource} id={n} />;
    case "project": return <ProjectDetail id={n} />;
    case "visit": return <VisitDetail id={n} />;
    case "production": return <ProductionDetail id={n} />;
    default: return <GenericDetail resource={resource} id={n} />;
  }
}

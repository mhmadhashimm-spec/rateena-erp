import { notFound } from "next/navigation";
import { guard } from "@/lib/page";
import { can } from "@/lib/auth";
import { Forbidden } from "@/components/Forbidden";
import { REPORT_MAP } from "@/lib/reports";
import { ReportViewer } from "@/components/ReportPages";
import { CustomReportView } from "@/components/CustomizePages";

export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (name.startsWith("custom-")) {
    const cid = Number(name.slice("custom-".length));
    const { ok } = await guard("reports.read");
    if (!ok || !Number.isFinite(cid) || cid <= 0) return <Forbidden />;
    return <CustomReportView id={cid} />;
  }
  const def = REPORT_MAP[name];
  if (!def) notFound();
  const { ok, user } = await guard("reports.read");
  if (!ok || (def.mod !== "ops" && !can(user, `${def.mod}.read`))) return <Forbidden />;
  return <ReportViewer name={name} canExport={can(user, "reports.export")} />;
}

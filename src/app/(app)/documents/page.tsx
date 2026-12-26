import { guard } from "@/lib/page";
import { Forbidden } from "@/components/Forbidden";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok, lang } = await guard("documents.read");
  if (!ok) return <Forbidden />;
  return (<><PageHeader title={lang === "ar" ? "إدارة المستندات" : "Document management"} subtitle={lang === "ar" ? "العقود وعروض الأسعار والمخططات والتقارير وشهادات الضمان مع تحكم في الوصول." : "Contracts, quotations, drawings, reports and warranty certificates with access control."} /><DocumentsPanel /></>);
}

import Link from "next/link";
import { guard } from "@/lib/page";
import { can } from "@/lib/auth";
import { Forbidden } from "@/components/Forbidden";
import { REPORTS } from "@/lib/reports";
import { MODULE_LABELS } from "@/lib/rbac";
import { PageHeader } from "@/components/ui";
import { q } from "@/lib/sql";
import { RES } from "@/lib/resources";

export const dynamic = "force-dynamic";
export default async function Page() {
  const { ok, user, lang } = await guard("reports.read");
  if (!ok) return <Forbidden />;
  const i = lang === "ar" ? 1 : 0;
  const custom: any[] = await q(`SELECT id, name_en, name_ar, entity FROM custom_reports WHERE is_active AND (shared OR created_by=$1) ORDER BY id DESC`, [user.id]).catch(() => []);
  const groups = new Map<string, typeof REPORTS>();
  for (const r of REPORTS) { if (r.mod !== "ops" && !can(user, `${r.mod}.read`)) continue; groups.set(r.mod, [...(groups.get(r.mod) ?? []), r]); }
  return (
    <>
      <PageHeader title={lang === "ar" ? "التقارير والتحليلات" : "Reports & analytics"} subtitle={lang === "ar" ? "جميع التقارير تُحسب مباشرة من البيانات الفعلية ويمكن تصديرها إلى Excel وPDF." : "All reports are computed live from operational data and can be exported to Excel / PDF."} />
      {custom.length > 0 && (
        <section className="mb-6"><h2 className="text-[13px] font-bold uppercase tracking-wider text-muted mb-2">{lang === "ar" ? "تقارير مخصصة" : "Custom reports"}</h2>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{custom.map((r: any) => <Link key={r.id} href={`/reports/custom-${r.id}`} className="card card-pad hover:shadow-md hover:border-sun transition-all anim-up"><div className="font-bold">{lang === "ar" ? (r.nameAr || r.nameEn) : (r.nameEn || r.nameAr)}</div><div className="text-muted text-[13px] mt-1">{RES[r.entity] ? RES[r.entity].title[i] : r.entity}</div></Link>)}</div></section>)}
      <div className="space-y-6">{[...groups.entries()].map(([mod, list]) => (
        <section key={mod}><h2 className="text-[13px] font-bold uppercase tracking-wider text-muted mb-2">{mod === "ops" ? (lang === "ar" ? "العمليات" : "Operations") : MODULE_LABELS[mod][i]}</h2>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{list.map((r) => <Link key={r.key} href={`/reports/${r.key}`} className="card card-pad hover:shadow-md hover:border-sun transition-all anim-up"><div className="font-bold">{r.title[i]}</div><div className="text-muted text-[13px] mt-1">{r.desc[i]}</div></Link>)}</div></section>))}</div>
    </>
  );
}

import type { ReactNode } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, getSettings, requestToken } from "@/lib/auth";
import { getLang } from "@/lib/server-i18n";
import { q1 } from "@/lib/sql";
import { AppProvider } from "@/components/i18n";
import { AppShell } from "@/components/AppShell";
import { isProductionMode } from "@/lib/production";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) {
    const h = await headers();
    console.log(JSON.stringify({ at: "layout-unauth", hasCookie: !!h.get("cookie")?.includes("sid="), hasSidt: !!h.get("x-sidt"), hasBearer: !!h.get("authorization"), proto: h.get("x-forwarded-proto"), host: h.get("x-forwarded-host") ?? h.get("host"), fetchSite: h.get("sec-fetch-site") }));
    const n = await q1("SELECT COUNT(*)::int AS n FROM users");
    redirect(n.n === 0 ? "/setup" : "/login");
  }
  const prefLang = (user.preferences as Record<string, any> | undefined)?.lang;
  const lang = prefLang === "en" || prefLang === "ar" ? prefLang : await getLang();
  const s = await getSettings();
  const token = await requestToken();
  // Two-factor verification is DISABLED by owner request (2026-12-26): no
  // enrollment gate — sign-in is password-only for all accounts.
  return (
    <AppProvider syncDir lang={lang} user={{ id: user.id, name: user.name, email: user.email, roleKey: user.roleKey, roleName: user.roleName, roleNameAr: user.roleNameAr, perms: user.perms, mfaEnabled: user.mfaEnabled, branchId: user.branchId, sessionBranchId: user.sessionBranchId, branchName: user.branchName, branchNameAr: user.branchNameAr, priceIncreasePct: user.priceIncreasePct, preferences: user.preferences ?? {} }} currency={s.currency ?? "USD"} company={s.company_name ?? "Rateena For Solar Solution"} trading={s.trading_name ?? "Rateena"} companyPhone={s.company_phone ?? ""} companyEmail={s.company_email ?? ""} companyWebsite={s.company_website ?? ""} companyAddress={s.company_address ?? ""} companyTaxNumber={s.company_tax_number ?? ""} companyRegNumber={s.company_reg_number ?? ""} sessionHint={isProductionMode() ? "" : token ?? ""} fxRate={Number(s.usd_rate_sdg) || 0} aedRate={Number(s.aed_rate_sdg) || 0} fxBasis={s.fx_basis ?? "per"}>
      <AppShell>{children}</AppShell>
    </AppProvider>
  );
}

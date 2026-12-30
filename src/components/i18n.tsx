"use client";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { wl, type Lang, type L2 } from "@/lib/i18n";
import { getSessionToken } from "@/lib/session-token";

export interface AppUser { id: number; name: string; email: string; roleKey: string; roleName: string; roleNameAr: string; perms: string[]; mfaEnabled?: boolean; branchId?: number | null; sessionBranchId?: number | null; branchName?: string | null; branchNameAr?: string | null; priceIncreasePct?: number; preferences?: Record<string, any> }
interface Ctx {
  lang: Lang; dir: "rtl" | "ltr"; user: AppUser | null; currency: string; company: string;
  trading: string; companyPhone: string; companyEmail: string; companyWebsite: string; companyAddress: string; companyTaxNumber: string; companyRegNumber: string;
  t: (en: string, ar: string) => string; l: (x: L2) => string; w: (v: unknown) => string;
  money: (n: unknown) => string; n: (v: unknown, d?: number) => string; dt: (v: unknown) => string;
  fxRate: number;
  aedRate: number;
  fxBasis: string;
  can: (perm: string) => boolean;
  setLang: (l: Lang) => void;
}
const C = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(C);

export function AppProvider({ lang: langProp, user, currency, company, trading = "", companyPhone = "", companyEmail = "", companyWebsite = "", companyAddress = "", companyTaxNumber = "", companyRegNumber = "", sessionHint = "", fxRate = 0, aedRate = 0, fxBasis = "per", syncDir = false, children }: { lang: Lang; user: AppUser | null; currency: string; company: string; trading?: string; companyPhone?: string; companyEmail?: string; companyWebsite?: string; companyAddress?: string; companyTaxNumber?: string; companyRegNumber?: string; sessionHint?: string; fxRate?: number; aedRate?: number; fxBasis?: string; syncDir?: boolean; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(langProp);
  /* Language switching must NOT depend on a full reload or on cookies alone:
     cookies are silently dropped inside embedded preview iframes, which made
     the EN button appear broken there. Switch instantly in state, mirror to
     <html lang/dir> + localStorage + cookie, and persist to the user profile
     (prefs.save) so the choice survives reloads and devices. */
  const setLang = (l: Lang) => {
    setLangState(l);
    try { document.documentElement.lang = l; document.documentElement.dir = l === "ar" ? "rtl" : "ltr"; } catch {}
    try { localStorage.setItem("rateena-lang", l); } catch {}
    try { document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=${location.protocol === "https:" ? "none; secure; partitioned" : "lax"}`; } catch {}
    if (user) {
      try {
        const tk = getSessionToken();
        fetch("/api/actions/prefs.save", { method: "POST", headers: { "content-type": "application/json", ...(tk ? { authorization: `Bearer ${tk}` } : {}) }, body: JSON.stringify({ key: "lang", value: l }) }).catch(() => {});
      } catch {}
    }
  };
  // Innermost ((app)) provider owns <html lang/dir>. Child effects run before
  // parent effects, so this marker lets the outer provider yield to it.
  useEffect(() => {
    if (!syncDir) return;
    try { (window as any).__rlangInner = lang; } catch {}
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Standalone provider (login/setup pages): restore saved language when no
  // inner provider exists (e.g. cookie blocked in an embedded preview).
  useEffect(() => {
    if (syncDir) return;
    try {
      if ((window as any).__rlangInner) return;
      const saved = localStorage.getItem("rateena-lang");
      if ((saved === "en" || saved === "ar") && saved !== langProp) {
        setLangState(saved);
        document.documentElement.lang = saved;
        document.documentElement.dir = saved === "ar" ? "rtl" : "ltr";
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const v = useMemo<Ctx>(() => {
    const loc = lang === "ar" ? "ar-u-nu-latn" : "en-US";
    const nf = (d: number) => new Intl.NumberFormat(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
    const perms = user?.perms ?? [];
    return {
      lang, dir: lang === "ar" ? "rtl" : "ltr", user, currency, company, trading, companyPhone, companyEmail, companyWebsite, companyAddress, companyTaxNumber, companyRegNumber, fxRate, aedRate, fxBasis: String(fxBasis || "per").toUpperCase(),
      t: (en, ar) => (lang === "ar" ? ar : en), l: (x) => x[lang === "ar" ? 1 : 0], w: (x) => wl(x, lang),
      money: (x) => {
        const amt = Number(x) || 0;
        const base = `${nf(2).format(amt)} ${currency}`;
        if (fxRate > 0 && currency !== "SDG") {
          const sdg = nf(0).format(Math.round(amt * fxRate));
          if (amt === 0) return lang === "ar" ? `${sdg} ج.س` : `SDG ${sdg}`;
          return lang === "ar" ? `${sdg} ج.س (${base})` : `SDG ${sdg} (${base})`;
        }
        return base;
      }, n: (x, d = 0) => nf(d).format(Number(x) || 0),
      dt: (x) => {
        if (!x) return "—";
        const s = String(x);
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        const d = new Date(s);
        return isNaN(d.getTime()) ? s : d.toLocaleString(loc, { dateStyle: "medium", timeStyle: "short" });
      },
      can: (p) => perms.includes("*") || perms.includes(p),
      setLang,
    };
  }, [lang, user, currency, company, trading, companyPhone, companyEmail, companyWebsite, companyAddress, companyTaxNumber, companyRegNumber, fxRate, aedRate, fxBasis]);
  return (
    <C.Provider value={v}>
      {sessionHint ? <script dangerouslySetInnerHTML={{ __html: `window.__SIDT__=${JSON.stringify(sessionHint)};` }} /> : null}
      {children}
    </C.Provider>
  );
}
export const useCan = () => useApp().can;

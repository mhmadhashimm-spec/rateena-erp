"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "@/components/i18n";
import { call, Field, ToastProvider, useRun } from "@/components/ui";
import { setSessionToken } from "@/lib/session-token";
import { Icon } from "@/components/icons";

function Shell({ title, sub, children, iconName = "LogIn" }: { title: string; sub: string; children: ReactNode; iconName?: string }) {
  const { t, lang, setLang } = useApp();
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.dataset.theme === "dark"); }, []);
  const toggleTheme = () => {
    const next = dark ? "light" : "dark";
    setDark(!dark);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("rateena-theme", next); } catch {}
  };
  const feats: [string, string][] = [
    [t("Solar projects from site survey & needs assessment to implementation & handover", "إدارة مشاريع الطاقة الشمسية من المعاينة ودراسة الاحتياجات حتى التنفيذ والتسليم"), "Sun"],
    [t("Inventory & equipment with serial numbers and warranties", "إدارة المخزون والمعدات بأرقامها التسلسلية وضماناتها"), "Package"],
    [t("Integrated accounting, invoices, expenses & financial approvals", "محاسبة متكاملة وإدارة الفواتير والمصروفات والموافقات المالية"), "Scale"],
    [t("Technical & field teams, installation, maintenance & after-sales services", "إدارة الفرق الفنية والميدانية وأعمال التركيب والصيانة وخدمات ما بعد البيع"), "Wrench"],
  ];
  return (
      <div className="min-h-screen grid lg:grid-cols-2">
        <div className="sun-bg pattern text-white p-10 hidden lg:flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -bottom-44 -start-44 w-[380px] h-[380px] rounded-full border border-white/10 pointer-events-none" />
          <div className="absolute -bottom-24 -start-24 w-[240px] h-[240px] rounded-full border border-white/10 pointer-events-none" />
          <div className="flex items-center gap-2.5 relative">
            <img src="/brand/rateena-mark.png" alt="" className="w-11 h-11 object-contain shrink-0" />
            <img src="/brand/rateena-wordmark.png" alt="Rateena" className="brand-wordmark" />
          </div>
          <div className="relative">
            <h2 className="text-4xl font-bold leading-snug mb-4">{t("Run your entire solar company on one platform.", "أَدِر شركة رتينة لحلول الطاقة الشمسية بالكامل من منصة واحدة.")}</h2>
            <ul className="space-y-3.5 text-white/85 mt-8">{feats.map((f, i) => <li key={i} className="flex items-center gap-3 text-[14px]"><span className="w-9 h-9 rounded-[8px] bg-white/10 border border-white/10 grid place-items-center shrink-0" style={{ color: "#a8fd69" }}><Icon name={f[1]} size={18} /></span>{f[0]}</li>)}</ul>
          </div>
          <div className="text-white/45 text-xs relative">© Rateena For Solar Solution</div>
        </div>
        <div className="flex items-center justify-center p-6 bg-page">
          <div className="w-full max-w-md anim-up">
            <div className="flex items-center justify-between mb-6">
              <button type="button" className="icon-btn" onClick={toggleTheme} title={dark ? t("Light theme", "الوضع الفاتح") : t("Dark theme", "الوضع الداكن")} aria-label={dark ? t("Light theme", "الوضع الفاتح") : t("Dark theme", "الوضع الداكن")}><Icon name={dark ? "Sun" : "Moon"} size={19} /></button>
              <button type="button" className="btn btn-sm" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>{lang === "ar" ? "English" : "العربية"}</button>
            </div>
            <div className="card p-7 rounded-[14px]">
              <img src="/brand/rateena-mark.png" alt="" className="h-14 w-14 object-contain mx-auto mb-4 lg:hidden" />
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-[10px] grid place-items-center shrink-0" style={{ background: "var(--green-tint)", color: "var(--green-ink)" }}><Icon name={iconName} size={22} /></span>
                <div className="min-w-0"><h1 className="text-[22px] font-bold text-txt leading-snug">{title}</h1><p className="text-muted text-[13px] mt-0.5">{sub}</p></div>
              </div>
              <div className="mt-6">{children}</div>
            </div>
          </div>
        </div>
      </div>
  );
}

export function LoginForm({ error }: { error?: string } = {}) {
  return (
    <ToastProvider>
      <LoginFormInner error={error} />
    </ToastProvider>
  );
}

function LoginFormInner({ error }: { error?: string } = {}) {
  const { t, l } = useApp();
  const { run, busy } = useRun();
  const [v, setV] = useState({ email: "", password: "" });
  const [mfaToken, setMfaToken] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [branches, setBranches] = useState<any[]>([]);
  const [branchId, setBranchId] = useState<number | null>(null);

  // Branch picker (chosen before credentials; last choice is remembered).
  useEffect(() => {
    call("/api/auth/branches").then((d: any) => setBranches(d?.branches ?? [])).catch(() => {});
    try {
      const saved = parseInt(localStorage.getItem("rateena.branchId") ?? "", 10);
      if (Number.isFinite(saved) && saved > 0) setBranchId(saved);
    } catch {}
  }, []);
  const pickBranch = (id: number) => {
    setBranchId(id);
    try { localStorage.setItem("rateena.branchId", String(id)); } catch {}
  };

  const errMsg = error === "invalid_credentials"
    ? t("Invalid email or password. Please check your credentials and try again.", "البريد الإلكتروني أو كلمة المرور غير صحيحة. تحقق من بياناتك وحاول مرة أخرى.")
    : error === "locked"
    ? t("Account temporarily locked. Try again later.", "الحساب مقفل مؤقتاً. حاول مرة أخرى لاحقاً.")
    : error === "disabled"
    ? t("This account is disabled.", "هذا الحساب معطّل.")
    : error === "mfa_required"
    ? t("This account requires two-factor authentication. Please sign in with the interactive form.", "هذا الحساب يتطلب التحقق بخطوتين. سجل الدخول من النموذج التفاعلي.")
    : error === "rate_limited"
    ? t("Too many attempts. Please wait a few minutes and try again.", "محاولات كثيرة جداً. انتظر بضع دقائق ثم حاول مرة أخرى.")
    : error === "branch_mismatch"
    ? t("This account belongs to a different branch. Please choose your own branch and try again.", "هذا الحساب تابع لفرع آخر. اختر فرعك الصحيح ثم حاول مرة أخرى.")
    : error
    ? t("Sign-in failed. Please try again.", "تعذّر تسجيل الدخول. حاول مرة أخرى.")
    : null;
  return (
    <Shell title={t("Sign in", "تسجيل الدخول")} iconName="LogIn" sub={t("Welcome back. Enter your credentials to continue.", "أهلاً بعودتك. أدخل بياناتك للمتابعة.")}>
      {errMsg ? (
        <div role="alert" className="mb-4 rounded-[10px] alert-red px-4 py-3 text-[13px] font-medium flex items-center gap-2"><Icon name="CircleAlert" size={17} className="shrink-0" />{errMsg}</div>
      ) : null}
      {mfaToken ? (
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const res = await run(() => call("/api/auth/mfa/verify", "POST", { mfaToken, code: mfaCode })); if (res) { if (res.token) setSessionToken(res.token); window.location.href = "/dashboard" + (res.token ? `?sidt=${encodeURIComponent(res.token)}` : ""); } }}>
          <Field label={t("Two-factor code", "رمز التحقق بخطوتين")}><input className="inp" dir="ltr" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} /></Field>
          <p className="text-xs text-muted leading-relaxed">{t("Enter the 6-digit code from your authenticator app, or one of your backup recovery codes.", "أدخل الرمز المكّون من 6 أرقام من تطبيق المصادقة، أو أحد رموز الاستعادة الاحتياطية.")}</p>
          <button type="submit" className="btn btn-primary w-full !min-h-[42px]" disabled={busy || !mfaCode.trim()}>{busy ? <span className="spinner" /> : <><Icon name="ShieldCheck" size={17} />{t("Verify & sign in", "تأكيد والدخول")}</>}</button>
          <button type="button" className="btn w-full" onClick={() => { setMfaToken(""); setMfaCode(""); }}>{t("Back to sign-in", "رجوع لتسجيل الدخول")}</button>
        </form>
      ) : (
      <form className="space-y-4" method="post" action="/api/auth/login-form" onSubmit={async (e) => { e.preventDefault(); const res = await run(() => call("/api/auth/login", "POST", { ...v, branchId: branchId ?? undefined })); if (res) { if (res.mfaRequired) { setMfaToken(res.mfaToken); return; } if (res.token) setSessionToken(res.token); window.location.href = "/dashboard" + (res.token ? `?sidt=${encodeURIComponent(res.token)}` : ""); } }}>
        {branches.length > 0 && (
          <div>
            <div className="text-[13px] font-semibold mb-2 flex items-center gap-1.5"><Icon name="MapPin" size={14} />{t("Choose your branch first", "اختر فرعك أولاً")}</div>
            <div className="grid grid-cols-2 gap-2">
              {branches.map((b: any) => (
                <button key={b.id} type="button" onClick={() => pickBranch(b.id)} aria-pressed={branchId === b.id}
                  className={`flex items-center gap-2 rounded-[10px] border px-3 py-2.5 text-start text-[13px] transition ${branchId === b.id ? "border-sun-500 bg-sun-50 font-bold" : "border-line hover:border-sun-300"}`}>
                  <Icon name="MapPin" size={15} className="shrink-0" />
                  <span className="leading-tight">{l([b.name, b.nameAr])}{b.isHq && <span className="block text-[11px] font-normal text-muted">{t("All branches", "كل الفروع")}</span>}</span>
                </button>
              ))}
            </div>
            <input type="hidden" name="branchId" value={branchId ?? ""} />
          </div>
        )}
        <Field label={t("Email", "البريد الإلكتروني")}><input className="inp" name="email" type="email" dir="ltr" autoComplete="username" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label={t("Password", "كلمة المرور")}><input className="inp" name="password" type="password" dir="ltr" autoComplete="current-password" required value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} /></Field>
        <button type="submit" className="btn btn-primary w-full !min-h-[42px]" disabled={busy}>{busy ? <span className="spinner" /> : <><Icon name="LogIn" size={17} />{t("Sign in", "دخول")}</>}</button>
        {branches.length > 0 && branchId == null && <p className="text-xs text-muted text-center">{t("Choosing a branch is optional — without it we open your account's own branch.", "اختيار الفرع اختياري — بدونه نفتح فرع حسابك تلقائيًا.")}</p>}
      </form>
      )}
    </Shell>
  );
}

export function SetupForm() {
  return (
    <ToastProvider>
      <SetupFormInner />
    </ToastProvider>
  );
}

function SetupFormInner() {
  const { t } = useApp();
  const { run, busy } = useRun();
  const [v, setV] = useState({ company: "", name: "", email: "", password: "", currency: "USD", taxRate: "0" });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <Shell title={t("Set up your company", "إعداد الشركة")} iconName="Sparkles" sub={t("Create the Super Admin account. This runs only once.", "أنشئ حساب مدير النظام. تتم هذه الخطوة مرة واحدة فقط.")}>
      <form className="space-y-3.5" onSubmit={async (e) => { e.preventDefault(); const res = await run(() => call("/api/auth/setup", "POST", v)); if (res) { if (res && res.token) setSessionToken(res.token); window.location.href = "/dashboard" + (res.token ? `?sidt=${encodeURIComponent(res.token)}` : ""); } }}>
        <Field label={t("Company name", "اسم الشركة")} req><input className="inp" required value={v.company} onChange={set("company")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Currency code", "رمز العملة")}><input className="inp" dir="ltr" maxLength={5} value={v.currency} onChange={set("currency")} /></Field>
          <Field label={t("Default tax rate %", "نسبة الضريبة الافتراضية %")}><input className="inp" type="number" step="any" min="0" value={v.taxRate} onChange={set("taxRate")} /></Field>
        </div>
        <Field label={t("Administrator name", "اسم المدير")} req><input className="inp" required value={v.name} onChange={set("name")} /></Field>
        <Field label={t("Email", "البريد الإلكتروني")} req><input className="inp" type="email" dir="ltr" required value={v.email} onChange={set("email")} autoComplete="username" /></Field>
        <Field label={t("Password (min 8 characters)", "كلمة المرور (8 أحرف على الأقل)")} req><input className="inp" type="password" dir="ltr" minLength={8} required value={v.password} onChange={set("password")} autoComplete="new-password" /></Field>
        <button type="submit" className="btn btn-primary w-full !min-h-[42px]" disabled={busy}>{busy ? <span className="spinner" /> : <><Icon name="Sparkles" size={17} />{t("Create & start", "إنشاء وبدء")}</>}</button>
      </form>
    </Shell>
  );
}

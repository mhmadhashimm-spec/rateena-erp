"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/i18n";
import { ApiFail, Field, ToastProvider, useRun } from "@/components/ui";
import { getSessionToken } from "@/lib/session-token";
import { Icon } from "@/components/icons";

/**
 * Forced two-factor enrollment screen for Super Admin / Owner accounts.
 * Rendered by the (app) layout instead of the app shell until MFA is enabled,
 * so privileged accounts cannot operate without a second factor.
 * Uses only existing design tokens/classes (no visual redesign).
 *
 * The pending secret is generated/passed by the server layout, so the secret
 * is visible even in embedded-preview browsers where client token plumbing
 * (localStorage/cookies) may be blocked. Requests still try every credential
 * channel (Bearer, ?sidt= for the proxy, cookies) for maximum resilience.
 */
function gateToken(): string {
  try {
    const u = new URLSearchParams(window.location.search).get("sidt");
    if (u) return u;
  } catch {}
  try {
    const h = (window as any).__SIDT__;
    if (typeof h === "string" && h) return h;
  } catch {}
  try {
    return getSessionToken() ?? "";
  } catch {
    return "";
  }
}

async function postSetup(body: unknown): Promise<any> {
  const t = gateToken();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (t) headers["authorization"] = `Bearer ${t}`;
  const url = "/api/auth/mfa/setup" + (t ? `?sidt=${encodeURIComponent(t)}` : "");
  let res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), credentials: "include", cache: "no-store" });
  if (res.status === 401 && t) {
    res = await fetch("/api/auth/mfa/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "include",
      cache: "no-store",
    });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiFail(data.error ?? `Request failed (${res.status})`, res.status, data.code);
  return data;
}

function MfaGateInner({ initialSecret = "", initialUri = "" }: { initialSecret?: string; initialUri?: string }) {
  const { t } = useApp();
  const { run, busy } = useRun();
  const [secret, setSecret] = useState(initialSecret);
  const [uri, setUri] = useState(initialUri);
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    // Best effort: mirror the landing token into cookies like AppShell does,
    // so subsequent navigations keep working in cookie-dropping iframes.
    try {
      const tok = gateToken();
      if (tok) {
        const secure = window.location.protocol === "https:" ? "; Secure; SameSite=None; Partitioned" : "; SameSite=Lax";
        document.cookie = `sid=${encodeURIComponent(tok)}; path=/; max-age=${12 * 3600}${secure}`;
        document.cookie = `sidt=${encodeURIComponent(tok)}; path=/; max-age=${12 * 3600}${secure}`;
      }
    } catch {}
    if (initialSecret) return;
    postSetup({ action: "init" })
      .then((d: any) => { setSecret(d.secret ?? ""); setUri(d.otpauthUrl ?? ""); })
      .catch((e: any) => setErr(e?.message ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verify = async () => {
    setErr("");
    const res: any = await run(() => postSetup({ action: "verify", code }), t("Two-factor authentication enabled", "تم تفعيل التحقق بخطوتين"));
    if (res?.backupCodes) setBackupCodes(res.backupCodes);
  };

  return (
    <div className="min-h-screen grid place-items-center bg-page p-6">
      <div className="w-full max-w-md anim-up">
        <div className="card p-7 rounded-[14px]">
          <div className="flex items-center gap-3 mb-4">
            <span className="w-11 h-11 rounded-[10px] grid place-items-center shrink-0" style={{ background: "var(--green-tint)", color: "var(--green-ink)" }}>
              <Icon name="ShieldCheck" size={22} />
            </span>
            <div>
              <h1 className="text-[20px] font-bold text-txt leading-snug">{t("Two-factor authentication required", "التحقق بخطوتين مطلوب")}</h1>
              <p className="text-muted text-[13px] mt-0.5">{t("Privileged accounts must enable a second factor before continuing.", "يجب تفعيل عامل ثانٍ لحسابات الإدارة العليا قبل المتابعة.")}</p>
            </div>
          </div>

          {backupCodes ? (
            <>
              <div className="rounded-[10px] alert-amber px-4 py-3 text-[13px] leading-relaxed mb-4">
                {t("Save these backup codes in a safe place. Each code works once and is shown only now.", "احفظ رموز الاستعادة الاحتياطية هذه في مكان آمن. كل رمز يُستخدم مرة واحدة ويظهر الآن فقط.")}
              </div>
              <div className="grid grid-cols-2 gap-2 mb-5" dir="ltr">
                {backupCodes.map((c) => (
                  <code key={c} className="text-center font-mono text-[14px] bg-soft border border-line rounded-[8px] py-2 select-all">{c}</code>
                ))}
              </div>
              <button type="button" className="btn btn-primary w-full !min-h-[42px]" onClick={() => window.location.reload()}>
                {t("I saved them — enter the system", "حفظتها — دخول النظام")}
              </button>
            </>
          ) : (
            <>
              <ol className="text-[13px] text-muted leading-relaxed space-y-1.5 mb-4 list-decimal ps-5">
                <li>{t("Open your authenticator app (Google/Microsoft Authenticator, Authy…).", "افتح تطبيق المصادقة (Google/Microsoft Authenticator أو Authy…).")}</li>
                <li>{t("Add an account using this manual key:", "أضف حسابًا باستخدام هذا المفتاح اليدوي:")}</li>
              </ol>
              <code dir="ltr" className="block text-center font-mono text-[15px] bg-soft border border-line rounded-[8px] py-3 px-2 mb-2 select-all break-all">{secret || "…"}</code>
              {uri && <p dir="ltr" className="text-[11px] text-muted break-all mb-4 select-all">{uri}</p>}
              {err && <div role="alert" className="mb-4 rounded-[10px] alert-red px-4 py-3 text-[13px] font-medium">{err}</div>}
              <div className="space-y-3">
                <Field label={t("Verification code from the app", "رمز التحقق من التطبيق")}>
                  <input className="inp" dir="ltr" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} />
                </Field>
                <button type="button" className="btn btn-primary w-full !min-h-[42px]" disabled={busy || code.replace(/[\s-]/g, "").length !== 6} onClick={verify}>
                  {busy ? <span className="spinner" /> : <>{t("Enable two-factor & continue", "تفعيل التحقق والمتابعة")}</>}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function MfaGate({ initialSecret = "", initialUri = "" }: { initialSecret?: string; initialUri?: string }) {
  return (
    <ToastProvider>
      <MfaGateInner initialSecret={initialSecret} initialUri={initialUri} />
    </ToastProvider>
  );
}

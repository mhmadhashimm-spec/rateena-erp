"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "@/components/i18n";
import { getSessionToken } from "@/lib/session-token";
import { Icon, hasIcon } from "@/components/icons";

/* ---------- API helper ---------- */
export class ApiFail extends Error { constructor(msg: string, public status: number, public code?: string) { super(msg); } }
export async function call<T = any>(url: string, method = "GET", body?: unknown): Promise<T> {
  const hdrs: Record<string, string> = {};
  if (body !== undefined) hdrs["content-type"] = "application/json";
  // Fallback auth for browsers that drop cookies inside embedded preview
  // iframes: the session token saved at login is sent as a Bearer token.
  try { const t = getSessionToken(); if (t) hdrs["authorization"] = `Bearer ${t}`; } catch {}
  const bodyStr = body !== undefined ? JSON.stringify(body) : undefined;
  const doFetch = () => fetch(url, { method, headers: Object.keys(hdrs).length ? hdrs : undefined, body: bodyStr, cache: "no-store" });
  let res = await doFetch();
  if (res.status === 401) {
    // Retry once on the other credential channel: a stale Bearer may be
    // rejected while the cookie works, and vice versa (preview iframes).
    if (hdrs["authorization"]) {
      delete hdrs["authorization"];
      res = await doFetch();
    } else {
      try {
        const t2 = getSessionToken();
        if (t2) { hdrs["authorization"] = `Bearer ${t2}`; res = await doFetch(); }
      } catch {}
    }
  }
  if (res.status === 401 && method === "GET") {
    // Self-heal lost client credentials (token/cookies dropped by an embedded
    // preview context): one hard reload re-issues them from the server layout
    // — or lands on /login if the session is truly gone. Guarded to fire at
    // most once per successful load, so it can never loop.
    try {
      let guarded = false;
      try { guarded = sessionStorage.getItem("auth-reloaded") === "1"; } catch {}
      if (!guarded) { try { guarded = new URLSearchParams(window.location.search).has("_ar"); } catch {} }
      if (!guarded) {
        try { sessionStorage.setItem("auth-reloaded", "1"); } catch {}
        const u = new URL(window.location.href);
        u.searchParams.set("_ar", "1");
        window.location.replace(u.toString());
        await new Promise<never>(() => {});
      }
    } catch {}
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Deliberately NO automatic redirect to /login on 401 (other than the
    // one-time GET reload above): page loads remain gated server-side, and
    // remaining API failures surface as errors in the UI instead of
    // bouncing the whole page in an enter/exit loop.
    throw new ApiFail(data.error ?? `Request failed (${res.status})`, res.status, data.code);
  }
  try { sessionStorage.removeItem("auth-reloaded"); } catch {}
  return data as T;
}
export const act = <T = any,>(name: string, body: unknown = {}) => call<T>(`/api/actions/${name}`, "POST", body);

/* ---------- toasts ---------- */
type Toast = { id: number; msg: string; type: "ok" | "err" | "info" };
const ToastCtx = createContext<(msg: string, type?: Toast["type"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((msg: string, type: Toast["type"] = "ok") => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, msg, type }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), type === "err" ? 6000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 z-[100] flex flex-col gap-2 sm:w-96 pointer-events-none">
        {list.map((t) => (
          <div key={t.id} className={`anim-up pointer-events-auto rounded-xl px-4 py-3 text-[13px] shadow-xl border flex gap-2.5 items-start bg-card ${t.type === "ok" ? "border-line text-txt" : t.type === "err" ? "border-line text-bad" : "border-line text-info"}`}>
            <span className="mt-0.5 shrink-0">{t.type === "ok" ? <Icon name="CircleCheck" size={18} /> : t.type === "err" ? <Icon name="CircleAlert" size={18} /> : <Icon name="Info" size={18} />}</span><span className="flex-1">{t.msg}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** runs an async action with toast + busy state */
export function useRun() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, okMsg?: string): Promise<T | undefined> => {
    setBusy(true);
    try { const r = await fn(); if (okMsg) toast(okMsg, "ok"); return r; }
    catch (e: any) { toast(e.message ?? "Error", "err"); return undefined; }
    finally { setBusy(false); }
  }, [toast]);
  return { run, busy };
}

/* ---------- primitives ---------- */
export function Spinner() { return <span className="spinner" />; }
export function Loading({ rows = 4 }: { rows?: number }) {
  return <div className="space-y-2 p-4">{Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-9" style={{ opacity: 1 - i * 0.15 }} />)}</div>;
}
export function Empty({ text, icon = "Sun" }: { text?: string; icon?: string }) {
  const { t } = useApp();
  return (
    <div className="py-12 px-4 text-center text-muted anim-up">
      <div className="mx-auto mb-3 w-14 h-14 rounded-full grid place-items-center" style={{ background: "var(--green-tint)", color: "var(--green-ink)" }}>
        <Icon name={hasIcon(icon) ? icon : "Sun"} size={26} />
      </div>
      <div className="text-[13px]">{text ?? t("No records found", "لا توجد سجلات")}</div>
    </div>
  );
}
export function ErrorBox({ msg, retry }: { msg: string; retry?: () => void }) {
  const { t } = useApp();
  return <div className="m-4 rounded-xl alert-red p-4 text-[13px] flex items-center justify-between gap-3"><span className="flex items-center gap-2"><Icon name="CircleAlert" size={17} className="shrink-0" />{msg}</span>{retry && <button className="btn btn-sm" onClick={retry}>{t("Retry", "إعادة المحاولة")}</button>}</div>;
}

const TONE: Record<string, string> = {
  green: "b-green", red: "b-red", amber: "b-amber", blue: "b-blue", gray: "b-gray", purple: "b-purple",
};
const STATUS_TONE: Record<string, string> = {
  active: "green", approved: "green", paid: "green", completed: "green", delivered: "green", won: "green", resolved: "green", closed: "gray", done: "green", posted: "green", accepted: "green", received: "green", present: "green", applied: "green", sent: "blue", selected: "green", converted: "purple", ok: "green", in_stock: "green", installed: "blue",
  draft: "gray", inactive: "gray", cancelled: "gray", void: "gray", todo: "gray", terminated: "gray", new: "blue", scheduled: "blue", open: "amber", pending: "amber", pending_approval: "amber", partial: "amber", in_progress: "blue", confirmed: "blue", planning: "gray", design: "blue", procurement: "purple", installation: "blue", testing: "purple",
  overdue: "red", rejected: "red", lost: "red", blocked: "red", expired: "red", absent: "red", defective: "red", urgent: "red", critical: "red", high: "amber", medium: "blue", low: "gray", late: "amber", low_stock: "red", on_hold: "amber", failed: "red", queued: "amber", issued: "blue", assigned: "blue", contacted: "blue", qualified: "purple", proposal: "purple", negotiation: "amber",
};
export function Badge({ v, tone }: { v: unknown; tone?: string }) {
  const { w } = useApp();
  if (v == null || v === "") return <span className="text-muted">—</span>;
  const key = String(v);
  return <span className={`badge ${TONE[tone ?? STATUS_TONE[key] ?? "gray"]}`}>{w(key)}</span>;
}

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean | "xl"; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 anim-in" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`modal-panel relative w-full ${wide === "xl" ? "sm:max-w-5xl" : wide ? "sm:max-w-3xl" : "sm:max-w-lg"} max-h-[94dvh] flex flex-col anim-up`}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 className="font-bold text-[15px]">{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="close"><Icon name="X" size={18} /></button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
        {footer && <div className="modal-footer px-5 py-3 flex flex-wrap justify-end gap-2 rounded-b-[14px]">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({ open, text, onYes, onNo }: { open: boolean; text: string; onYes: () => void; onNo: () => void }) {
  const { t } = useApp();
  return <Modal open={open} onClose={onNo} title={t("Please confirm", "يرجى التأكيد")} footer={<><button className="btn" onClick={onNo}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" onClick={onYes}>{t("Confirm", "تأكيد")}</button></>}><p>{text}</p></Modal>;
}

export function PageHeader({ title, subtitle, actions, back, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="page-heading anim-up">
      <div className="min-w-0">
        {back}
        {eyebrow && <div className="eyebrow"><span className="online-dot" />{eyebrow}</div>}
        <h1>{title}<span className="heading-dot">.</span></h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="heading-actions no-print">{actions}</div>}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: ReactNode }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line mb-4 no-print">
      {tabs.map((x) => (
        <button key={x.key} onClick={() => onChange(x.key)} className={`px-4 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${value === x.key ? "border-sun text-txt" : "border-transparent text-muted hover:text-txt"}`}>{x.label}</button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, tone, delta }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "warn"; delta?: number | null }) {
  return (
    <div className="card card-pad anim-up">
      <div className="text-[12px] font-semibold text-muted">{label}</div>
      <div className={`text-[24px] font-bold mt-1 tabular-nums ${tone === "bad" ? "text-bad" : tone === "good" ? "text-ok" : tone === "warn" ? "text-sun-600" : "text-txt"}`}>{value}</div>
      <div className="flex items-center gap-2 text-[12px] mt-0.5 min-h-4">
        {delta != null && Number.isFinite(delta) && <span className={`inline-flex items-center gap-1 font-semibold ${delta >= 0 ? "text-ok" : "text-bad"}`}><Icon name={delta >= 0 ? "TrendingUp" : "TrendingDown"} size={14} />{Math.abs(delta).toFixed(1)}%</span>}
        {sub && <span className="text-muted">{sub}</span>}
      </div>
    </div>
  );
}

export function Field({ label, children, req, wide }: { label: ReactNode; children: ReactNode; req?: boolean; wide?: boolean }) {
  return <div className={wide ? "sm:col-span-2" : ""}><label className="label">{label}{req && <span className="text-bad"> *</span>}</label>{children}</div>;
}

export function Progress({ value, tone }: { value: number; tone?: string }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return <div className="flex items-center gap-2 min-w-24"><div className="h-2 flex-1 rounded-full bg-soft2 overflow-hidden"><div className={`h-full rounded-full transition-all duration-700 ${tone ?? (v >= 100 ? "bg-ok" : "bg-sun")}`} style={{ width: `${v}%` }} /></div><span className="text-[11.5px] text-muted tabular-nums w-9 text-end">{v}%</span></div>;
}

export function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const h = setTimeout(() => setD(v), ms); return () => clearTimeout(h); }, [v, ms]);
  return d;
}

export function useFetch<T = any>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);
  const [tick, setTick] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    if (!url) return;
    const id = ++last.current;
    setLoading(true);
    call<T>(url).then((d) => { if (id === last.current) { setData(d); setError(null); } })
      .catch((e) => id === last.current && setError(e.message)).finally(() => id === last.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, tick, ...deps]);
  return { data, error, loading, reload: () => setTick((x) => x + 1) };
}

/* ---------- export helpers ---------- */
export function downloadFile(name: string, mime: string, content: string) {
  const blob = new Blob(["\ufeff" + content], { type: mime + ";charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function exportRows(name: string, kind: "csv" | "xls", headers: string[], rows: unknown[][], rtl: boolean) {
  if (kind === "csv") {
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    downloadFile(`${name}.csv`, "text/csv", [headers, ...rows].map((r) => r.map(q).join(",")).join("\r\n"));
  } else {
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${esc(name).slice(0, 30)}</x:Name><x:WorksheetOptions>${rtl ? "<x:DisplayRightToLeft/>" : ""}</x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head><body><table border="1"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`;
    downloadFile(`${name}.xls`, "application/vnd.ms-excel", html);
  }
}

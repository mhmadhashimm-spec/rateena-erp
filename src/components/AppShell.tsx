"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "@/components/i18n";
import { NAV } from "@/lib/nav";
import { act, call, Modal, ToastProvider, useRun, Field } from "@/components/ui";
import { getSessionToken, setSessionToken } from "@/lib/session-token";
import { Icon } from "@/components/icons";

function Bell() {
  const { lang, t } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ rows: any[]; unread: number }>({ rows: [], unread: 0 });
  const box = useRef<HTMLDivElement>(null);
  const load = (run = false) => call(`/api/notifications?limit=12${run ? "&run=1" : ""}`).then(setData).catch(() => {});
  useEffect(() => { load(true); const i = setInterval(() => load(), 60000); return () => clearInterval(i); }, []);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  const sevColor: Record<string, string> = { critical: "bg-bad", warning: "bg-amber-400", info: "bg-info" };
  return (
    <div className="relative" ref={box}>
      <button type="button" className="icon-btn relative" onClick={() => { setOpen(!open); if (!open) load(); }} aria-label="notifications" title={t("Notifications", "الإشعارات")}>
        <Icon name="Bell" size={20} />{data.unread > 0 && <span className="absolute top-0 end-0 bg-bad text-white text-[10px] rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center font-bold">{data.unread > 99 ? "99+" : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute end-0 mt-2 w-[min(92vw,380px)] card shadow-2xl z-40 anim-in overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-line"><b>{t("Notifications", "الإشعارات")}</b><button className="text-xs text-info" onClick={async () => { await act("notification.read", { all: true }); load(); }}>{t("Mark all read", "تحديد الكل كمقروء")}</button></div>
          <div className="max-h-96 overflow-auto">
            {data.rows.length === 0 && <div className="p-6 text-center text-muted">{t("You're all caught up", "لا توجد إشعارات")}</div>}
            {data.rows.map((n) => (
              <button key={n.id} className={`w-full text-start px-4 py-3 border-b border-line/70 hover:bg-soft flex gap-3 ${n.isRead ? "opacity-60" : ""}`}
                onClick={async () => { setOpen(false); if (!n.isRead) await act("notification.read", { id: n.id }); load(); if (n.link) router.push(n.link); }}>
                <i className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${sevColor[n.severity] ?? "bg-info"}`} />
                <span className="min-w-0"><span className="block text-[13px] font-semibold">{lang === "ar" ? n.titleAr : n.title}</span>{(lang === "ar" ? n.bodyAr : n.body) && <span className="block text-xs text-muted truncate">{lang === "ar" ? n.bodyAr : n.body}</span>}</span>
              </button>
            ))}
          </div>
          <Link href="/notifications" prefetch={false} className="block text-center text-sm py-2.5 text-info hover:bg-soft" onClick={() => setOpen(false)}>{t("View all", "عرض الكل")}</Link>
        </div>
      )}
    </div>
  );
}

function PasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useApp();
  const { run, busy } = useRun();
  const [v, setV] = useState({ current: "", password: "" });
  return (
    <Modal open={open} onClose={onClose} title={t("Change password", "تغيير كلمة المرور")} footer={<><button className="btn" onClick={onClose}>{t("Cancel", "إلغاء")}</button>
      <button className="btn btn-primary" disabled={busy} onClick={async () => { if (await run(() => act("password.change", v), t("Password updated", "تم تحديث كلمة المرور"))) { setV({ current: "", password: "" }); onClose(); } }}>{t("Save", "حفظ")}</button></>}>
      <div className="space-y-3">
        <Field label={t("Current password", "كلمة المرور الحالية")}><input className="inp" type="password" value={v.current} onChange={(e) => setV({ ...v, current: e.target.value })} autoComplete="current-password" /></Field>
        <Field label={t("New password (min 8 characters)", "كلمة المرور الجديدة (8 أحرف على الأقل)")}><input className="inp" type="password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} autoComplete="new-password" /></Field>
      </div>
    </Modal>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { l, can, company, trading, lang, t, user } = useApp();
  const path = usePathname();
  const [msgUnread, setMsgUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => call("/api/messages?box=counts").then((d: any) => { if (alive) setMsgUnread((d.dmUnread ?? 0) + (d.broadcastUnread ?? 0)); }).catch(() => {});
    load();
    const i = setInterval(load, 30000);
    return () => { alive = false; clearInterval(i); };
  }, [path]);
  // Collapsed sidebar groups persist in the user's server preferences
  // (key "sidebar") with a localStorage mirror — they must survive reloads.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    const saved = (user?.preferences?.sidebar?.collapsed ?? {}) as Record<string, boolean>;
    return saved && typeof saved === "object" ? saved : {};
  });
  useEffect(() => {
    try {
      const raw = localStorage.getItem("rateena-sidebar-collapsed");
      if (raw) { const saved = JSON.parse(raw) as Record<string, boolean>; setCollapsed((prev) => ({ ...saved, ...prev })); }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggleGroup = (key: string) => {
    const next = { ...collapsed, [key]: !collapsed[key] };
    setCollapsed(next);
    try { localStorage.setItem("rateena-sidebar-collapsed", JSON.stringify(next)); } catch {}
    act("prefs.save", { key: "sidebar", value: { collapsed: next } }).catch(() => {});
  };
  const sp = useSearchParams();
  const full = path + (sp.toString() ? "?" + sp.toString() : "");
  const isActive = (href: string) => (href.includes("?") ? full === href : path === href || (href !== "/dashboard" && path.startsWith(href + "/")) && !(href === "/r/contracts" && full.includes("type=maintenance")));
  const workspaceName = company || trading || "Rateena";
  return (
    <div className="sidebar h-full flex flex-col">
      <Link href="/dashboard" prefetch={false} onClick={onNavigate} className="brand-solar" aria-label={workspaceName}>
        <img src="/brand/rateena-mark.png" alt="" className="brand-logo-mark" />
        <img src="/brand/rateena-wordmark.png" alt="Rateena" className="brand-wordmark" />
      </Link>
      <div className="workspace-solar">
        <span className="workspace-avatar"><Icon name="Building2" size={18} /></span>
        <span className="min-w-0">
          <strong>{workspaceName}</strong>
          <span className="ws-sub">{lang === "ar" ? "إدارة الطاقة الشمسية" : "Solar energy management"}</span>
        </span>
        <Icon name="ChevronsUpDown" size={15} className="ws-chevron" />
      </div>
      <nav className="sidebar-nav">
        {NAV.map((g) => {
          const items = g.items.filter((i) => i.perm === "*any" || can(i.perm));
          if (!items.length) return null;
          const closed = collapsed[g.key];
          return (
            <div key={g.key} className="nav-group-solar">
              <button type="button" className="nav-label-solar" aria-expanded={!closed} onClick={() => toggleGroup(g.key)}>
                <span>{l(g.title)}</span>
                <Icon name="ChevronDown" size={13} className={`transition-transform duration-200 ${closed ? "-rotate-90 rtl:rotate-90" : ""}`} />
              </button>
              {!closed && <div>{items.map((i) => (
                <Link key={i.href} href={i.href} prefetch={false} onClick={onNavigate} className={`nav-link ${isActive(i.href) ? "active" : ""}`}>
                  <Icon name={i.icon} size={19} /><span className="truncate flex-1">{l(i.title)}</span>
                  {i.href === "/messages" && msgUnread > 0 && <span className="ms-auto shrink-0 min-w-[20px] h-5 px-1 rounded-full bg-bad text-white text-[11px] font-bold inline-flex items-center justify-center">{msgUnread > 99 ? "99+" : msgUnread}</span>}
                </Link>
              ))}</div>}
            </div>
          );
        })}
      </nav>
      <div className="sidebar-bottom-solar">
        <div className="sidebar-footer-solar"><span className="online-dot" /><span>{t("All systems operational", "النظام يعمل بكفاءة")}</span><span className="ms-auto" dir="ltr">v1.0</span></div>
      </div>
    </div>
  );
}

function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, l, can, lang } = useApp();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const all: any[] = NAV.flatMap((g) => g.items.filter((i) => i.perm === "*any" || can(i.perm)).map((i) => ({ ...i, group: g.title })));
  const quickHrefs = ["/dashboard", "/r/customers", "/r/quotes", "/r/projects", "/r/products", "/reports", "/admin/settings"];
  const qn = q.trim().toLowerCase();
  const [hits, setHits] = useState<any[]>([]);
  const navResults: any[] = qn
    ? all.filter((i) => i.title[0].toLowerCase().includes(qn) || i.title[1].toLowerCase().includes(qn) || i.href.toLowerCase().includes(qn))
    : quickHrefs.map((h) => all.find((i) => i.href === h)).filter(Boolean);
  const results: any[] = qn ? [...hits, ...navResults] : navResults;
  useEffect(() => { if (open) { setQ(""); setSel(0); const id = setTimeout(() => inputRef.current?.focus(), 40); return () => clearTimeout(id); } }, [open]);
  useEffect(() => { setSel(0); }, [q]);
  // Entity search (like Odoo's global search): records across modules the user may read.
  useEffect(() => {
    if (!open || q.trim().length < 2) { setHits([]); return; }
    const term = q.trim();
    const SEARCHABLE = [
      { resource: "customers", perm: "crm.read", icon: "Users", group: ["Customers", "العملاء"] as [string, string] },
      { resource: "projects", perm: "projects.read", icon: "Sun", group: ["Projects", "المشاريع"] as [string, string] },
      { resource: "quotes", perm: "sales.read", icon: "FileText", group: ["Quotations", "عروض الأسعار"] as [string, string] },
      { resource: "invoices", perm: "sales.read", icon: "Receipt", group: ["Invoices", "الفواتير"] as [string, string] },
      { resource: "products", perm: "inventory.read", icon: "Package", group: ["Products & equipment", "المنتجات والمعدات"] as [string, string] },
      { resource: "serial_numbers", perm: "inventory.read", icon: "ScanBarcode", group: ["Serial numbers", "الأرقام التسلسلية"] as [string, string] },
      { resource: "employees", perm: "hr.read", icon: "ContactRound", group: ["Employees", "الموظفون"] as [string, string] },
      { resource: "suppliers", perm: "procurement.read", icon: "Truck", group: ["Suppliers", "الموردون"] as [string, string] },
    ];
    const tId = setTimeout(async () => {
      const out: any[] = [];
      await Promise.all(SEARCHABLE.filter((s) => can(s.perm)).map(async (s) => {
        try {
          const d = await call(`/api/r/${s.resource}?search=${encodeURIComponent(term)}&pageSize=3`);
          for (const row of d.rows ?? []) {
            const title = row.name || row.title || row.number || row.code || row.sku || row.serial || row.serialNumber;
            if (!title) continue;
            const sub = [row.code, row.number, row.sku, row.serial, row.serialNumber, row.phone, row.email].filter((x, i, a) => x && a.indexOf(x) === i && String(x) !== String(title))[0] ?? "";
            out.push({ href: `/r/${s.resource}/${row.id}`, icon: s.icon, title: [String(title), String(title)], group: s.group, sub: String(sub) });
          }
        } catch {}
      }));
      setHits(out.slice(0, 12));
    }, 250);
    return () => clearTimeout(tId);
  }, [open, q, can]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, Math.max(0, results.length - 1))); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
      else if (e.key === "Enter" && results[sel]) { e.preventDefault(); const href = results[sel].href; onClose(); router.push(href); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, results, sel, onClose, router]);
  if (!open) return null;
  const go = (href: string) => { onClose(); router.push(href); };
  return (
    <div className="search-backdrop anim-in" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="search-modal anim-up" role="dialog" aria-modal="true" aria-label={t("Search", "بحث")}>
        <div className="search-modal-input">
          <Icon name="Search" size={19} className="shrink-0" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search customers, projects, invoices...", "ابحث عن عميل، مشروع، فاتورة...")} />
          <kbd>Esc</kbd>
        </div>
        <div className="search-results">
          {results.length ? (
            <>
              <span className="search-hint">{qn ? t("Results", "النتائج") : t("Jump to a module", "انتقل بسرعة إلى وحدة")}</span>
              {results.map((i: any, idx: number) => (
                <button key={i.href} type="button" className={`search-result ${idx === sel ? "sel" : ""}`} onMouseEnter={() => setSel(idx)} onClick={() => go(i.href)}>
                  <span className="sr-icon"><Icon name={i.icon} size={18} /></span>
                  <span className="flex-1 min-w-0 truncate">{l(i.title)}<small>{l(i.group)}{i.sub ? ` • ${i.sub}` : ""}</small></span>
                  <Icon name="ArrowUpLeft" size={14} className="text-muted rtl:-scale-x-100 shrink-0" />
                </button>
              ))}
            </>
          ) : (
            <div className="py-10 text-center text-muted">
              <Icon name="Search" size={30} className="mx-auto mb-2 opacity-60" />
              <div className="text-[13px]">{t("No matching results", "لا توجد نتائج مطابقة")}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useApp();
  const steps: [number, string, string][] = [
    [1, t("Set up company", "إعداد الشركة"), t("Create an administrator account and set currency and company details.", "أنشئ حساب المدير وحدد العملة والبيانات الأساسية.")],
    [2, t("Add core data", "إضافة البيانات الأساسية"), t("Add customers, products, warehouses and suppliers.", "أضف العملاء والمنتجات والمستودعات والموردين.")],
    [3, t("Manage projects and sales", "إدارة المشاريع والمبيعات"), t("Convert quotes to orders and invoices, and track projects and stock.", "حوّل عروض الأسعار إلى طلبات وفواتير، وتتبع المشاريع والمخزون.")],
  ];
  return (
    <Modal open={open} onClose={onClose} title={t("Welcome to Rateena", "مرحباً بك في رتينة")}>
      <div className="help-hero">
        <Icon name="Sun" size={42} className="mx-auto" />
        <h3>{t("Better energy. Smarter management.", "طاقة أفضل. إدارة أذكى.")}</h3>
        <p>{t("An integrated system for solar energy companies, from your first customer to handover and maintenance.", "نظام متكامل لإدارة شركات الطاقة الشمسية، من أول عميل حتى التسليم والصيانة.")}</p>
      </div>
      <div className="help-steps">
        {steps.map(([n, title, desc]) => (
          <div key={n}><span>{n}</span><div><strong>{title}</strong><p>{desc}</p></div></div>
        ))}
      </div>
    </Modal>
  );
}

function BroadcastBanner() {
  const { t } = useApp();
  const path = usePathname();
  const router = useRouter();
  const [bc, setBc] = useState<any>(null);
  const load = useCallback(() => call("/api/messages?box=broadcasts&unread=1&limit=1").then((d: any) => setBc(d.rows?.[0] ?? null)).catch(() => {}), []);
  useEffect(() => { load(); const i = setInterval(load, 60000); return () => clearInterval(i); }, [load, path]);
  if (!bc || path === "/messages") return null;
  return (
    <div className="mx-4 lg:mx-8 mt-4 card p-4 flex items-start gap-3 anim-up" style={{ background: "var(--amber-bg)", border: "1px solid var(--border)" }}>
      <span className="w-10 h-10 rounded-[10px] grid place-items-center shrink-0" style={{ background: "var(--card)", color: "var(--amber-ink)" }}><Icon name="Megaphone" size={19} /></span>
      <div className="flex-1 min-w-0">
        <b className="block truncate">{t("Announcement from management", "إعلان من الإدارة")}: {bc.title}</b>
        <p className="text-sm truncate">{bc.body}</p>
      </div>
      <div className="flex gap-2 shrink-0">
        <button type="button" className="btn btn-sm" onClick={() => router.push("/messages?tab=broadcasts")}>{t("View", "عرض")}</button>
        <button type="button" className="btn btn-sm btn-primary" onClick={async () => { await call("/api/messages", "POST", { action: "readBroadcast", id: bc.id }).catch(() => {}); setBc(null); }}>{t("Got it", "تم الفهم")}</button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, l, lang, user, company, trading, setLang } = useApp();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pw, setPw] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const path = usePathname();
  const sp2 = useSearchParams();
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  // Solaria theme: persisted in localStorage under rateena-theme (set pre-paint by root layout script)
  useEffect(() => {
    try {
      const saved = localStorage.getItem("rateena-theme");
      if (saved === "dark" || saved === "light") { document.documentElement.dataset.theme = saved; setTheme(saved); }
      else if (document.documentElement.dataset.theme === "dark") setTheme("dark");
    } catch {}
  }, []);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("rateena-theme", next); } catch {}
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  const fullPath = path + (sp2.toString() ? "?" + sp2.toString() : "");
  const crumbItem = NAV.flatMap((g) => g.items)
    .filter((i) => { const base = i.href.split("?")[0]; return i.href === fullPath || path === base || path.startsWith(base + "/"); })
    .sort((a, b) => b.href.length - a.href.length)[0];
  const crumbTitle = crumbItem ? l(crumbItem.title) : t("Dashboard", "لوحة التحكم");
  // Token fallback for browsers that drop cookies / block localStorage in
  // embedded preview iframes: keep the ?sidt= landing token in memory (and in
  // localStorage when allowed), try to (re)set the cookie from JS, and append
  // the token to Next RSC navigation requests (fetch shim) so client-side page
  // changes stay authenticated. The param is intentionally left in the URL so a
  // full reload in a storage-blocked iframe can re-land authenticated via
  // proxy.ts; AppShell is only mounted inside the authenticated app.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const sidt = params.get("sidt");
      if (sidt) {
        setSessionToken(sidt);
        const secure = window.location.protocol === "https:";
        document.cookie = `sid=${encodeURIComponent(sidt)}; path=/; max-age=${12 * 3600}${secure ? "; Secure; SameSite=None; Partitioned" : "; SameSite=Lax"}`;
        document.cookie = `sidt=${encodeURIComponent(sidt)}; path=/; max-age=${12 * 3600}${secure ? "; Secure; SameSite=None; Partitioned" : "; SameSite=Lax"}`;
      }
    } catch {}
    const w = window as any;
    if (!w.__sidtFetchPatched) {
      w.__sidtFetchPatched = true;
      const origFetch = window.fetch.bind(window);
      window.fetch = (input: any, init?: any) => {
        try {
          const token = getSessionToken();
          if (token) {
            const urlStr: string | undefined = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
            const isApi = !!urlStr && urlStr.includes("/api/");
            const isRsc = !!urlStr && urlStr.includes("_rsc=");
            if (urlStr && (isRsc || isApi) && !urlStr.includes("sidt=")) {
              const newUrl = `${urlStr}${urlStr.includes("?") ? "&" : "?"}sidt=${encodeURIComponent(token)}`;
              if (typeof input === "string" || input instanceof URL) return origFetch(newUrl, init);
              return origFetch(newUrl, new Request(input as Request, init));
            }
            if (isApi && input instanceof Request && !input.headers.has("authorization")) {
              const h = new Headers(input.headers); h.set("x-sidt", token);
              return origFetch(new Request(input, { headers: h }));
            }
          }
        } catch {}
        return origFetch(input, init);
      };
    }
  }, []);
  useEffect(() => {
    try {
      const token = getSessionToken();
      if (token) {
        const u = new URL(window.location.href);
        if (!u.searchParams.get("sidt")) { u.searchParams.set("sidt", token); window.history.replaceState(null, "", u.toString()); }
      }
    } catch {}
  }, [path]);
  const logout = async () => { setSessionToken(null); await call("/api/auth/logout", "POST").catch(() => {}); window.location.href = "/login"; };
  return (
    <ToastProvider>
      <div className="min-h-screen">
        <aside className="hidden lg:block fixed inset-y-0 start-0 w-[248px] min-[1450px]:w-[260px] z-30 shadow-[0_0_40px_rgba(6,14,28,.18)]"><Sidebar /></aside>
        {drawer && <div className="lg:hidden fixed inset-0 z-40 anim-in"><div className="absolute inset-0 bg-ink/60" onClick={() => setDrawer(false)} /><div className="absolute inset-y-0 start-0 w-72 max-w-[85vw] anim-up shadow-2xl"><Sidebar onNavigate={() => setDrawer(false)} /></div></div>}
        <div className="app-main-col lg:ps-[248px] min-[1450px]:ps-[260px] min-h-screen flex flex-col">
          <header className="topbar">
            <button type="button" className="icon-btn lg:hidden" onClick={() => setDrawer(true)} aria-label="menu"><Icon name="Menu" size={20} /></button>
            <img src="/brand/rateena-mark.png" alt="" className="mobile-brand-mark" />
            <div className="breadcrumb-solar">
              <span className="crumb-home"><Icon name="House" size={17} /></span>
              <span className="crumb-sep">/</span>
              <span className="crumb-current">{crumbTitle}</span>
            </div>
            {(user?.branchNameAr || user?.branchName) && (
              <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-sun-50 border border-sun-200 px-2.5 py-1 text-[12px] font-semibold text-sun-700 whitespace-nowrap" title={t("Your branch", "فرعك")}>
                <Icon name="MapPin" size={13} />{lang === "ar" ? (user.branchNameAr ?? user.branchName) : (user.branchName ?? user.branchNameAr)}
              </span>
            )}
            <button type="button" className="global-search" onClick={() => setSearchOpen(true)} title={t("Search (Ctrl+K)", "بحث (Ctrl+K)")}>
              <Icon name="Search" size={17} className="shrink-0" />
              <span className="hidden md:inline whitespace-nowrap overflow-hidden text-ellipsis">{t("Search customers, projects, invoices...", "ابحث عن عميل، مشروع، فاتورة...")}</span>
              <kbd className="hidden lg:inline">Ctrl K</kbd>
            </button>
            <div className="top-actions-solar">
              <button type="button" className="icon-btn" onClick={toggleTheme} title={theme === "dark" ? t("Light theme", "الوضع الفاتح") : t("Dark theme", "الوضع الداكن")} aria-label={theme === "dark" ? t("Light theme", "الوضع الفاتح") : t("Dark theme", "الوضع الداكن")}><Icon name={theme === "dark" ? "Sun" : "Moon"} size={19} /></button>
              <button type="button" className="lang-btn-solar" onClick={() => setLang(lang === "ar" ? "en" : "ar")}><Icon name="Globe" size={16} />{lang === "ar" ? "EN" : "عربي"}</button>
              <button type="button" className="icon-btn" onClick={() => setHelpOpen(true)} title={t("Help", "المساعدة")} aria-label={t("Help", "المساعدة")}><Icon name="CircleHelp" size={20} /></button>
              <Bell />
              <span className="top-divider-solar hidden sm:block" />
              <div className="relative" ref={menuRef}>
                <button type="button" className="profile-solar" onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu}>
                  <span className="avatar-solar">{user?.name?.[0]?.toUpperCase() ?? "?"}</span>
                  <span className="hidden sm:block text-start">
                    <span className="profile-name">{user?.name}</span>
                    <span className="profile-role">{lang === "ar" ? user?.roleNameAr : user?.roleName}</span>
                  </span>
                  <Icon name="ChevronDown" size={14} className="hidden sm:block text-muted" />
                </button>
                {menu && (
                  <div className="absolute end-0 mt-2 w-60 card shadow-2xl z-40 anim-in py-1">
                    <div className="px-4 py-2.5 border-b border-line"><div className="font-semibold truncate text-[13px]">{user?.name}</div><div className="text-xs text-muted truncate" dir="ltr">{user?.email}</div>
                      {(user?.branchNameAr || user?.branchName) && <div className="text-xs text-muted truncate mt-0.5">{t("Branch", "الفرع")}: <b className="text-txt">{lang === "ar" ? (user.branchNameAr ?? user.branchName) : (user.branchName ?? user.branchNameAr)}</b></div>}
                      {!user?.perms?.includes("*") && <div className="text-xs text-muted truncate mt-0.5">{t("Max sale price increase", "أقصى زيادة في سعر البيع")}: <b className="text-txt">{user?.priceIncreasePct ?? 0}%</b></div>}
                    </div>
                    <button type="button" className="w-full flex items-center gap-2.5 text-start px-4 py-2.5 text-[13px] hover:bg-soft" onClick={() => { setMenu(false); setPw(true); }}><Icon name="Lock" size={16} className="text-muted shrink-0" />{t("Change password", "تغيير كلمة المرور")}</button>
                    <button type="button" className="w-full flex items-center gap-2.5 text-start px-4 py-2.5 text-[13px] hover:bg-soft text-bad" onClick={logout}><Icon name="LogOut" size={16} className="shrink-0" />{t("Sign out", "تسجيل الخروج")}</button>
                  </div>
                )}
              </div>
            </div>
          </header>
          <BroadcastBanner />
          <main className="content-solar">{children}</main>
          <footer className="main-footer-solar no-print">
            <span>© {new Date().getFullYear()} {trading || company || "Rateena"}. {t("Smarter management for sustainable energy.", "إدارة ذكية لطاقة مستدامة.")}</span>
            <span className="secure-note"><span className="online-dot" />{t("Your data is securely stored", "بياناتك محفوظة بأمان")}<Icon name="ShieldCheck" size={13} /></span>
          </footer>
        </div>
        <PasswordModal open={pw} onClose={() => setPw(false)} />
        <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
        <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      </div>
    </ToastProvider>
  );
}

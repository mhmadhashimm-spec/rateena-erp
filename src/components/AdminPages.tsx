"use client";
import { memo, useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { act, Badge, Confirm, Empty, ErrorBox, Field, Loading, Modal, PageHeader, useFetch, useRun } from "@/components/ui";
import { RefSelect } from "@/components/FormFields";
import { ResourceList } from "@/components/ResourceList";
import { ACTIONS, ACTION_LABELS, MODULES, MODULE_LABELS } from "@/lib/rbac";

function MatrixBase({ value, onChange, disabled }: { value: Set<string>; onChange: (s: Set<string>) => void; disabled?: boolean }) {
  const { l, t } = useApp();
  const toggle = (p: string) => { const s = new Set(value); s.has(p) ? s.delete(p) : s.add(p); onChange(s); };
  const all = value.has("*");
  return (
    <div className="overflow-x-auto rounded-xl border border-line"><table className="tbl"><thead><tr><th>{t("Module", "الوحدة")}</th>{ACTIONS.map((a) => <th key={a} className="text-center">{l(ACTION_LABELS[a])}</th>)}</tr></thead>
      <tbody>{MODULES.map((m) => <tr key={m}><td className="font-semibold">{l(MODULE_LABELS[m])}</td>{ACTIONS.map((a) => { const p = `${m}.${a}`; return <td key={a} className="text-center"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" disabled={disabled || all} checked={all || value.has(p)} onChange={() => toggle(p)} /></td>; })}</tr>)}</tbody></table></div>
  );
}
const Matrix = memo(MatrixBase);

export function UsersPage() {
  const { t, l, dt, can, user } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch("/api/user-admin");
  const [ed, setEd] = useState<any>(null);
  const [eff, setEff] = useState<Set<string>>(new Set());
  const rolePerms = (key: string) => new Set<string>(data?.roles.find((r: any) => r.key === key)?.permissions ?? []);
  const open = (u: any | null) => {
    const base = u ? u : { name: "", email: "", roleKey: "sales_rep", phone: "", isActive: true, grants: [], denies: [], password: "" };
    setEd({ ...base, password: "" });
    const rp = rolePerms(base.roleKey);
    setEff(new Set([...rp, ...base.grants].filter((p) => !base.denies.includes(p))));
  };
  const setRole = (key: string) => { setEd({ ...ed, roleKey: key }); setEff(rolePerms(key)); };
  const save = async () => {
    const rp = rolePerms(ed.roleKey); const star = rp.has("*");
    const grants = star ? [] : [...eff].filter((p) => !rp.has(p)); const denies = star ? [] : [...rp].filter((p) => !eff.has(p));
    if (await run(() => act("user.save", { ...ed, grants, denies }), t("User saved", "تم حفظ المستخدم"))) { setEd(null); reload(); }
  };
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  return (
    <>
      <PageHeader title={t("Users & permissions", "المستخدمون والصلاحيات")} subtitle={t("Assign a role, then fine-tune view / add / edit / delete / approve / export per module for each user.", "حدّد الدور ثم اضبط صلاحيات العرض والإضافة والتعديل والحذف والاعتماد والتصدير لكل وحدة لكل مستخدم.")} actions={can("admin.create") && <button className="btn btn-primary" onClick={() => open(null)}>+ {t("New user", "مستخدم جديد")}</button>} />
      <div className="card overflow-x-auto anim-up"><table className="tbl"><thead><tr><th>{t("Name", "الاسم")}</th><th>{t("Email", "البريد")}</th><th>{t("Role", "الدور")}</th><th>{t("Branch", "الفرع")}</th><th>{t("Overrides", "استثناءات")}</th><th>{t("Last login", "آخر دخول")}</th><th>{t("Status", "الحالة")}</th><th /></tr></thead>
        <tbody>{data.users.map((u: any) => { const r = data.roles.find((x: any) => x.key === u.roleKey); const br = (data.branches ?? []).find((b: any) => b.id === u.branchId); return (
          <tr key={u.id}><td className="font-semibold">{u.name}</td><td dir="ltr">{u.email}</td><td><span className="badge b-blue">{r ? l([r.name, r.nameAr]) : u.roleKey}</span></td><td>{br ? <span className="badge b-green">{l([br.name, br.nameAr])}</span> : "—"}{Number(u.priceIncreasePct) > 0 && <div className="text-[11px] text-muted mt-0.5">+{u.priceIncreasePct}%</div>}</td><td>{u.grants.length + u.denies.length ? <span className="badge b-amber">+{u.grants.length} / −{u.denies.length}</span> : "—"}</td><td className="text-xs text-muted">{u.lastLoginAt ? dt(u.lastLoginAt) : "—"}</td><td>{u.lockedUntil && new Date(u.lockedUntil) > new Date() ? <Badge v="blocked" /> : <Badge v={u.isActive ? "active" : "inactive"} />}</td>
            <td className="text-end">{can("admin.update") && <button className="btn btn-sm" onClick={() => open(u)}><Icon name="Pencil" size={15} />{t("Edit", "تعديل")}</button>}</td></tr>); })}</tbody></table></div>
      <Modal open={!!ed} onClose={() => setEd(null)} wide="xl" title={ed?.id ? t("Edit user", "تعديل مستخدم") : t("New user", "مستخدم جديد")} footer={<><button className="btn" onClick={() => setEd(null)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" disabled={busy} onClick={save}>{t("Save", "حفظ")}</button></>}>
        {ed && <div className="space-y-4"><div className="grid sm:grid-cols-2 gap-3.5">
          <Field label={t("Full name", "الاسم الكامل")} req><input className="inp" value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} /></Field>
          <Field label={t("Email", "البريد الإلكتروني")} req><input className="inp" dir="ltr" type="email" value={ed.email} onChange={(e) => setEd({ ...ed, email: e.target.value })} /></Field>
          <Field label={ed.id ? t("New password (leave empty to keep)", "كلمة مرور جديدة (اتركها فارغة للإبقاء)") : t("Password (min 8)", "كلمة المرور (8 أحرف على الأقل)")} req={!ed.id}><input className="inp" dir="ltr" type="password" autoComplete="new-password" value={ed.password} onChange={(e) => setEd({ ...ed, password: e.target.value })} /></Field>
          <Field label={t("Phone", "الهاتف")}><input className="inp" dir="ltr" value={ed.phone ?? ""} onChange={(e) => setEd({ ...ed, phone: e.target.value })} /></Field>
          <Field label={t("Role", "الدور")} req><select className="inp" value={ed.roleKey} onChange={(e) => setRole(e.target.value)}>{data.roles.map((r: any) => <option key={r.key} value={r.key}>{l([r.name, r.nameAr])}</option>)}</select></Field>
          <Field label={["super_admin", "owner", "general_manager"].includes(ed.roleKey) ? t("Home branch (optional — HQ roles see all branches)", "الفرع الرئيسي (اختياري — أدوار الإدارة ترى كل الفروع)") : t("Home branch (required — this account enters this branch only)", "الفرع الرئيسي (إلزامي — هذا الحساب يدخل هذا الفرع فقط)")}><select className="inp" value={ed.branchId ?? ""} onChange={(e) => setEd({ ...ed, branchId: e.target.value ? Number(e.target.value) : null })}>{["super_admin", "owner", "general_manager"].includes(ed.roleKey) && <option value="">{t("All branches (unrestricted)", "كل الفروع (بدون تقييد)")}</option>}{!["super_admin", "owner", "general_manager"].includes(ed.roleKey) && <option value="">{t("— choose a branch —", "— اختر فرعًا —")}</option>}{(data.branches ?? []).map((b: any) => <option key={b.id} value={b.id}>{l([b.name, b.nameAr])}</option>)}</select>{!["super_admin", "owner", "general_manager"].includes(ed.roleKey) && <p className="text-[11px] text-muted mt-1 leading-snug">{t("This user will only ever see and enter this branch — no other branch will appear anywhere in their account.", "لن يرى هذا المستخدم إلا هذا الفرع ولن يدخله غيره — لن تظهر بقية الفروع في حسابه نهائيًا.")}</p>}</Field>
          <Field label={t("Max price increase % — sellers only (Super Admin sets it)", "أقصى زيادة تسعير % — للبائعين (يحددها مدير النظام)")}><input className="inp" type="number" min="0" max="100" step="any" dir="ltr" value={ed.priceIncreasePct ?? 0} disabled={user?.roleKey !== "super_admin"} onChange={(e) => setEd({ ...ed, priceIncreasePct: e.target.value === "" ? 0 : Number(e.target.value) })} /></Field>
          <Field label=""><label className="flex items-center gap-2 min-h-[38px] mt-5"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" checked={ed.isActive} onChange={(e) => setEd({ ...ed, isActive: e.target.checked })} />{t("Account active", "الحساب نشط")}</label></Field></div>
          <div><div className="font-bold mb-1">{t("Detailed permissions for this user", "الصلاحيات التفصيلية لهذا المستخدم")}</div><p className="text-xs text-muted mb-2">{t("Starts from the role defaults. Changes are saved as per-user grants/denials.", "تبدأ من افتراضيات الدور. تُحفظ التغييرات كاستثناءات خاصة بالمستخدم.")}</p>
            {rolePerms(ed.roleKey).has("*") ? <div className="badge b-green">{t("Full access (all permissions)", "صلاحيات كاملة")}</div> : <Matrix value={eff} onChange={setEff} />}</div></div>}
      </Modal>
    </>
  );
}

export function RolesPage() {
  const { t, l, can } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch("/api/user-admin");
  const [sel, setSel] = useState<string | null>(null);
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [nw, setNw] = useState<any>(null);
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const role = data.roles.find((r: any) => r.key === sel);
  const pick = (r: any) => { setSel(r.key); setPerms(new Set(r.permissions)); };
  return (
    <>
      <PageHeader title={t("Roles", "الأدوار")} subtitle={t("Role permissions are the defaults for all users with that role.", "صلاحيات الدور هي الافتراضي لكل مستخدم يحمل هذا الدور.")} actions={can("admin.update") && <button className="btn btn-primary" onClick={() => setNw({ key: "", name: "", nameAr: "" })}>+ {t("New role", "دور جديد")}</button>} />
      <div className="grid lg:grid-cols-[280px_1fr] gap-4 items-start">
        <div className="card p-2 space-y-0.5">{data.roles.map((r: any) => <button key={r.key} className={`w-full text-start px-3 py-2 rounded-lg ${sel === r.key ? "bg-sun-50 font-bold" : "hover:bg-slate-50"}`} onClick={() => pick(r)}>{l([r.name, r.nameAr])}<div className="text-[11px] text-muted font-normal">{r.permissions.includes("*") ? t("All permissions", "كل الصلاحيات") : `${r.permissions.length} ${t("permissions", "صلاحية")}`}</div></button>)}</div>
        <div>{!role ? <div className="card"><Empty text={t("Select a role", "اختر دوراً")} /></div> : (
          <div className="card card-pad anim-up"><div className="flex items-center justify-between mb-3"><div className="font-bold text-lg">{l([role.name, role.nameAr])}</div>
            {can("admin.update") && role.key !== "super_admin" && <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { if (await run(() => act("role.save", { key: role.key, permissions: [...perms] }), t("Role saved", "تم حفظ الدور"))) reload(); }}>{t("Save", "حفظ")}</button>}</div>
            {role.key === "super_admin" ? <div className="badge b-green">{t("Super Admin always has full access", "مدير النظام يملك صلاحيات كاملة دائماً")}</div> : <Matrix value={perms} onChange={setPerms} disabled={!can("admin.update")} />}</div>)}</div>
      </div>
      <Modal open={!!nw} onClose={() => setNw(null)} title={t("New role", "دور جديد")} footer={<><button className="btn" onClick={() => setNw(null)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" onClick={async () => { if (await run(() => act("role.save", { ...nw, permissions: ["dashboard.read"] }), t("Role created", "تم إنشاء الدور"))) { setNw(null); reload(); } }}>{t("Create", "إنشاء")}</button></>}>
        {nw && <div className="space-y-3"><Field label={t("Key (latin)", "المعرّف (لاتيني)")}><input className="inp" dir="ltr" value={nw.key} onChange={(e) => setNw({ ...nw, key: e.target.value })} /></Field><Field label={t("Name (EN)", "الاسم (إنجليزي)")}><input className="inp" value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} /></Field><Field label={t("Name (AR)", "الاسم (عربي)")}><input className="inp" value={nw.nameAr} onChange={(e) => setNw({ ...nw, nameAr: e.target.value })} /></Field></div>}</Modal>
    </>
  );
}

const SETTING_FIELDS: [string, string, string, string][] = [
  ["company_name", "Company name", "اسم الشركة", "text"], ["trading_name", "Trading name", "الاسم التجاري", "text"], ["company_address", "Address", "العنوان", "text"], ["company_phone", "Phone", "الهاتف", "text"], ["company_email", "Email", "البريد الإلكتروني", "text"], ["company_website", "Website", "الموقع الإلكتروني", "text"], ["company_tax_number", "Tax number (VAT)", "الرقم الضريبي", "text"], ["company_reg_number", "Commercial registration (CR) no.", "رقم السجل التجاري", "text"], ["primary_color", "Primary color (hex)", "اللون الأساسي (hex)", "text"],
  ["tax_rate", "Default tax rate %", "نسبة الضريبة الافتراضية %", "number"], ["commission_rate", "Sales commission rate %", "نسبة عمولة المبيعات %", "number"],
  ["invoice_terms_days", "Invoice payment terms (days)", "مدة سداد الفواتير (يوم)", "number"], ["invoice_due_soon_days", "Alert: invoices due within (days)", "تنبيه: فواتير تستحق خلال (يوم)", "number"], ["supplier_due_days", "Alert: supplier invoices due within (days)", "تنبيه: فواتير الموردين تستحق خلال (يوم)", "number"], ["quote_followup_days", "Alert: sent quotes follow-up after (days)", "تنبيه: متابعة عروض الأسعار بعد (يوم)", "number"], ["warranty_alert_days", "Warranty alert (days before expiry)", "تنبيه الضمان (أيام قبل الانتهاء)", "number"], ["backup_retention_days", "Auto-backup retention (days)", "الاحتفاظ بالنسخ التلقائية (يوم)", "number"], ["work_start", "Work start time (HH:MM)", "بداية الدوام (HH:MM)", "text"],
];
export function ExchangeRatesCard({ initial }: { initial: Record<string, any> }) {
  const { t, can, n } = useApp();
  const { run, busy } = useRun();
  const [fx, setFx] = useState({ usd_rate_sdg: initial.usd_rate_sdg ?? "", aed_rate_sdg: initial.aed_rate_sdg ?? "", currency: initial.currency ?? "SDG", fx_basis: String(initial.fx_basis ?? "per").toUpperCase() });
  const set = (k: string, val: any) => setFx((p) => ({ ...p, [k]: val }));
  return (
    <div id="fx-rates" className="card card-pad max-w-3xl anim-up mb-4 scroll-mt-24" style={{ borderColor: "var(--green-border)", background: "var(--green-tint)" }}>
      <div className="font-bold text-[16px] flex items-center gap-2" style={{ color: "var(--green-ink)" }}><Icon name="Banknote" size={19} />{t("Today's exchange rates (vs SDG)", "أسعار العملات اليوم (مقابل الجنيه السوداني)")}</div>
      <p className="text-[12.5px] mt-2 leading-relaxed">{t("Edit the dollar and dirham rates here, inside the system. On save, every product price entered in USD/AED is shown in SDG at the new rate everywhere, and draft invoices, orders and quotes reprice to today's rate when opened. Issued documents keep their printed amounts.", "عدّل سعري الدولار والدرهم هنا من داخل النظام. عند الحفظ يُعرض كل سعر منتج مدخل بالدولار/الدرهم بالجنيه بالسعر الجديد في كل النظام، وتُعاد تسعير المسودات (فواتير وطلبات وعروض) بسعر اليوم عند فتحها. أما المستندات الصادرة فتبقى مبالغها المطبوعة كما هي.")}</p>
      <div className="grid sm:grid-cols-3 gap-3.5 mt-4">
        <Field label={t("USD rate today — 1 USD equals (SDG)", "سعر الدولار اليوم — 1 دولار = كم جنيه")}><input className="inp" type="number" step="any" min="0" value={fx.usd_rate_sdg} onChange={(e) => set("usd_rate_sdg", e.target.value)} disabled={!can("admin.update")} /></Field>
        <Field label={t("AED rate today — 1 AED equals (SDG)", "سعر الدرهم اليوم — 1 درهم = كم جنيه")}><input className="inp" type="number" step="any" min="0" value={fx.aed_rate_sdg} onChange={(e) => set("aed_rate_sdg", e.target.value)} disabled={!can("admin.update")} /></Field>
        <Field label={t("Currency code", "رمز العملة")}><input className="inp" value={fx.currency} onChange={(e) => set("currency", e.target.value)} disabled={!can("admin.update")} /></Field>
      </div>
      <div className="mt-4">
        <Field label={t("Pricing basis for SDG prices", "أساس التسعير بالجنيه السوداني")}>
          <div className="flex flex-wrap gap-2">
            {([["per", t("Each product's own currency", "حسب عملة كل منتج")], ["USD", t("US dollar (USD)", "الدولار الأمريكي")], ["AED", t("UAE dirham (AED)", "الدرهم الإماراتي")]] as const).map(([val, label]) => (
              <button key={val} type="button" disabled={!can("admin.update")} onClick={() => set("fx_basis", val)}
                className={`px-3 py-1.5 rounded-lg border text-[13px] font-semibold transition ${fx.fx_basis === val ? "bg-[#248a18] text-white border-[#248a18]" : "bg-card border-line text-muted hover:text-txt"}`}>{label}</button>
            ))}
          </div>
        </Field>
        <p className="text-[11.5px] text-muted mt-1.5 leading-relaxed">{t("Choose how foreign product prices convert to SDG: per product currency (default), or price everything off today's dollar rate, or off today's dirham rate. Changing the basis reprices draft documents when opened; issued documents never change.", "اختر كيف تُحوَّل أسعار المنتجات الأجنبية إلى الجنيه: حسب عملة كل منتج (الافتراضي)، أو التسعير كله بسعر الدولار اليوم، أو بسعر الدرهم اليوم. تغيير الأساس يُعيد تسعير المسودات عند فتحها؛ والمستندات الصادرة لا تتغير أبدًا.")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 mt-4">
        {Number(fx.usd_rate_sdg) > 0 && <span className="font-bold text-sun-600 text-[13px]">100 USD ≈ {n(Number(fx.usd_rate_sdg) * 100)} {t("SDG", "ج.س")}</span>}
        {Number(fx.aed_rate_sdg) > 0 && <span className="font-bold text-sun-600 text-[13px]">100 AED ≈ {n(Number(fx.aed_rate_sdg) * 100)} {t("SDG", "ج.س")}</span>}
        {can("admin.update") && <button className="btn btn-primary ms-auto" disabled={busy} onClick={async () => { if (await run(() => act("settings.save", { values: fx }), t("Exchange rates saved — prices updated everywhere", "تم حفظ أسعار العملات — حُدّثت الأسعار في كل النظام"))) setTimeout(() => window.location.reload(), 600); }}>{busy ? <span className="spinner" /> : t("Save rates", "حفظ الأسعار")}</button>}
      </div>
    </div>
  );
}

export function FxPage({ initial }: { initial: Record<string, any> }) {
  const { t } = useApp();
  return (
    <>
      <PageHeader title={t("Today's exchange rates", "أسعار العملات اليوم")} subtitle={t("Set today's dollar and dirham rates against the Sudanese pound. Saving updates all prices in the system immediately.", "اضبط سعري الدولار والدرهم اليوم مقابل الجنيه السوداني. الحفظ يحدّث كل الأسعار في النظام فورًا.")} />
      <ExchangeRatesCard initial={initial} />
      <div className="card card-pad max-w-3xl anim-up">
        <div className="font-bold mb-2">{t("How the new rates apply", "كيف تنعكس الأسعار الجديدة؟")}</div>
        <ul className="text-[13px] leading-loose text-muted list-disc ps-5 space-y-1">
          <li>{t("Product prices entered in USD/AED are displayed in SDG at the new rate everywhere (products list and product page), with the original amount beside them.", "أسعار المنتجات المدخلة بالدولار/الدرهم تُعرض بالجنيه بالسعر الجديد في كل مكان (قائمة المنتجات وصفحة المنتج)، وبجانبها القيمة الأصلية.")}</li>
          <li>{t("New lines added to invoices, orders and quotes convert at today's rate automatically.", "البنود الجديدة المضافة للفواتير والطلبات وعروض الأسعار تُحوَّل بسعر اليوم تلقائيًا.")}</li>
          <li>{t("Draft documents reprice to today's rate when you open their lines — press \"Save line items\" to lock the new prices in.", "المستندات في حالة مسودة تُعاد تسعيرها بسعر اليوم عند فتح بنودها — اضغط «حفظ البنود» لتثبيت الأسعار الجديدة.")}</li>
          <li>{t("Issued documents keep their printed amounts (they are posted in the accounts and cannot change afterwards).", "المستندات الصادرة تبقى مبالغها المطبوعة كما هي (مرحّلة في الحسابات ولا تتغير بعد صدورها).")}</li>
        </ul>
      </div>
    </>
  );
}

export function SettingsPage({ initial }: { initial: Record<string, any> }) {
  const { t, l, can } = useApp();
  const { run, busy } = useRun();
  const [v, setV] = useState<Record<string, any>>(initial);
  const saveMain = async () => {
    const rest = { ...v };
    delete rest.usd_rate_sdg; delete rest.aed_rate_sdg; delete rest.currency;
    if (await run(() => act("settings.save", { values: rest }), t("Settings saved", "تم حفظ الإعدادات"))) setTimeout(() => window.location.reload(), 600);
  };
  return (
    <>
      <PageHeader title={t("System settings", "إعدادات النظام")} />
      <ExchangeRatesCard initial={initial} />
      <div className="card card-pad max-w-3xl anim-up"><div className="grid sm:grid-cols-2 gap-3.5">{SETTING_FIELDS.map(([k, en, ar, type]) => <Field key={k} label={l([en, ar])}><input className="inp" type={type} step="any" value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} disabled={!can("admin.update")} /></Field>)}</div>
        {can("admin.update") && <div className="mt-5 flex justify-end"><button className="btn btn-primary" disabled={busy} onClick={saveMain}>{t("Save settings", "حفظ الإعدادات")}</button></div>}</div>
    </>
  );
}

const ENTITIES = ["purchase_order", "purchase_request", "expense", "leave_request", "quote", "payroll_run", "commission"];
export function WorkflowsPage() {
  const { t, l, w, money, can } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch("/api/r/approval_flows?pageSize=100&sort=entity_type&dir=asc");
  const roles = useFetch("/api/user-admin");
  const [ed, setEd] = useState<any>(null);
  const [del, setDel] = useState<number | null>(null);
  const raw = useFetch("/api/workflow-flows");
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const flows = raw.data?.rows ?? [];
  const reloadAll = () => { reload(); raw.reload(); };
  return (
    <>
      <PageHeader title={t("Approval workflows", "مسارات الموافقات")} subtitle={t("Define who approves each operation, by amount threshold and in sequence.", "حدّد من يوافق على كل عملية حسب حد المبلغ وبالتسلسل.")} actions={can("admin.update") && <button className="btn btn-primary" onClick={() => setEd({ name: "", entityType: "purchase_order", minAmount: 0, isActive: true, steps: [{ role: "finance_manager", label: "" }] })}>+ {t("New workflow", "مسار جديد")}</button>} />
      {!flows.length ? <div className="card"><Empty /></div> : <div className="space-y-3">{flows.map((f: any) => (
        <div key={f.id} className="card card-pad anim-up"><div className="flex flex-wrap items-center gap-3"><div className="font-bold">{f.name}</div><Badge v={f.entityType} tone="blue" />{!f.isActive && <Badge v="inactive" />}<span className="text-muted text-sm">≥ {money(f.minAmount)}</span>
          <div className="ms-auto flex gap-2">{can("admin.update") && <button className="btn btn-sm" onClick={() => setEd({ ...f })}><Icon name="Pencil" size={15} /></button>}{can("admin.delete") && <button className="btn btn-sm btn-danger" onClick={() => setDel(f.id)}><Icon name="Trash2" size={15} /></button>}</div></div>
          <div className="flex flex-wrap items-center gap-2 mt-3">{f.steps.map((s: any, i: number) => <span key={i} className="flex items-center gap-2"><span className="badge b-amber">{i + 1}. {s.label || (s.role ? roles.data?.roles.find((r: any) => r.key === s.role) ? l([roles.data.roles.find((r: any) => r.key === s.role).name, roles.data.roles.find((r: any) => r.key === s.role).nameAr]) : s.role : `#${s.userId}`)}</span>{i < f.steps.length - 1 && <span className="text-muted">→</span>}</span>)}</div></div>))}</div>}
      <Modal open={!!ed} onClose={() => setEd(null)} wide title={ed?.id ? t("Edit workflow", "تعديل المسار") : t("New workflow", "مسار جديد")} footer={<><button className="btn" onClick={() => setEd(null)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" disabled={busy} onClick={async () => { if (await run(() => act("flow.save", ed), t("Workflow saved", "تم حفظ المسار"))) { setEd(null); reloadAll(); } }}>{t("Save", "حفظ")}</button></>}>
        {ed && <div className="space-y-4"><div className="grid sm:grid-cols-2 gap-3.5"><Field label={t("Name", "الاسم")} req><input className="inp" value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} /></Field>
          <Field label={t("Applies to", "ينطبق على")}><select className="inp" value={ed.entityType} onChange={(e) => setEd({ ...ed, entityType: e.target.value })}>{ENTITIES.map((x) => <option key={x} value={x}>{w(x)}</option>)}</select></Field>
          <Field label={t("Minimum amount", "الحد الأدنى للمبلغ")}><input className="inp" type="number" min="0" step="any" value={ed.minAmount} onChange={(e) => setEd({ ...ed, minAmount: e.target.value })} /></Field>
          <Field label=""><label className="flex items-center gap-2 mt-5"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" checked={ed.isActive} onChange={(e) => setEd({ ...ed, isActive: e.target.checked })} />{t("Active", "نشط")}</label></Field></div>
          <div><div className="font-bold mb-2">{t("Approval steps (in order)", "خطوات الاعتماد (بالترتيب)")}</div>
            {ed.steps.map((s: any, i: number) => <div key={i} className="flex flex-wrap items-end gap-2 mb-2"><span className="badge b-amber mb-2">{i + 1}</span>
              <div className="flex-1 min-w-40"><label className="label">{t("Role", "الدور")}</label><select className="inp" value={s.role ?? ""} onChange={(e) => { const st = [...ed.steps]; st[i] = { ...s, role: e.target.value || undefined }; setEd({ ...ed, steps: st }); }}><option value="">— {t("or specific user", "أو مستخدم محدد")} —</option>{roles.data?.roles.map((r: any) => <option key={r.key} value={r.key}>{l([r.name, r.nameAr])}</option>)}</select></div>
              <div className="flex-1 min-w-40"><label className="label">{t("Specific user", "مستخدم محدد")}</label><RefSelect res="users" value={s.userId} onChange={(v) => { const st = [...ed.steps]; st[i] = { ...s, userId: v ?? undefined }; setEd({ ...ed, steps: st }); }} /></div>
              <div className="flex-1 min-w-32"><label className="label">{t("Label", "التسمية")}</label><input className="inp" value={s.label ?? ""} onChange={(e) => { const st = [...ed.steps]; st[i] = { ...s, label: e.target.value }; setEd({ ...ed, steps: st }); }} /></div>
              <button className="btn btn-icon text-bad" onClick={() => setEd({ ...ed, steps: ed.steps.filter((_: any, j: number) => j !== i) })}><Icon name="X" size={15} /></button></div>)}
            <button className="btn btn-sm" onClick={() => setEd({ ...ed, steps: [...ed.steps, { role: "general_manager", label: "" }] })}>+ {t("Add step", "إضافة خطوة")}</button></div></div>}
      </Modal>
      <Confirm open={del != null} text={t("Delete this workflow?", "حذف هذا المسار؟")} onNo={() => setDel(null)} onYes={async () => { const id = del; setDel(null); if (await run(() => act("flow.delete", { id }), t("Deleted", "تم الحذف"))) reloadAll(); }} />
    </>
  );
}

const CFG: Record<string, [string, string, string][]> = {
  whatsapp: [["webhookUrl", "Webhook / gateway URL", "رابط البوابة (Webhook)"], ["token", "API token", "مفتاح API"], ["senderId", "WhatsApp Business number / phone ID", "رقم واتساب للأعمال"]],
  email: [["webhookUrl", "Mail relay / webhook URL", "رابط خدمة البريد"], ["token", "API key", "مفتاح API"], ["fromEmail", "From address", "عنوان المرسل"]],
  sms: [["webhookUrl", "SMS gateway URL", "رابط بوابة الرسائل"], ["token", "API key", "مفتاح API"], ["senderId", "Sender ID", "اسم المرسل"]],
};
export function IntegrationsPage() {
  const { t, l, can } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch("/api/integrations");
  const [ed, setEd] = useState<any>(null);
  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  return (
    <>
      <PageHeader title={t("Integrations", "التكاملات")} subtitle={t("Channels are prepared for WhatsApp Business, email and SMS. Credentials are stored encrypted; messages are POSTed to your gateway/webhook.", "القنوات جاهزة لواتساب للأعمال والبريد والرسائل. تُخزن بيانات الاعتماد مشفرة وتُرسل الرسائل إلى البوابة/Webhook الخاص بك.")} />
      <div className="grid md:grid-cols-3 gap-3 mb-6">{data.rows.map((i: any) => (
        <div key={i.id} className="card card-pad anim-up"><div className="flex items-center justify-between"><div className="font-bold">{i.name}</div><Badge v={i.enabled ? "active" : "inactive"} /></div>
          <p className="text-muted text-xs mt-1 truncate" dir="ltr">{i.config.webhookUrl ?? "—"}</p>{can("admin.update") && <button className="btn btn-sm mt-3" onClick={() => setEd({ ...i, config: { ...i.config } })}><Icon name="Settings" size={15} />{t("Configure", "إعداد")}</button>}</div>))}</div>
      <ResourceList resource="message_outbox" title={t("Message outbox", "صادر الرسائل")} pageSize={10} />
      <Modal open={!!ed} onClose={() => setEd(null)} title={ed?.name} footer={<><button className="btn" onClick={() => setEd(null)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" disabled={busy} onClick={async () => { if (await run(() => act("integration.save", { id: ed.id, enabled: ed.enabled, config: ed.config }), t("Saved", "تم الحفظ"))) { setEd(null); reload(); } }}>{t("Save", "حفظ")}</button></>}>
        {ed && <div className="space-y-3"><label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4 accent-[#248a18]" checked={ed.enabled} onChange={(e) => setEd({ ...ed, enabled: e.target.checked })} />{t("Enabled", "مفعّل")}</label>
          {CFG[ed.channel].map(([k, en, ar]) => <Field key={k} label={l([en, ar])}><input className="inp" dir="ltr" type={/token|key/i.test(k) ? "password" : "text"} value={ed.config[k] ?? ""} onChange={(e) => setEd({ ...ed, config: { ...ed.config, [k]: e.target.value } })} /></Field>)}</div>}
      </Modal>
    </>
  );
}

export function BackupsPage() {
  const { t, dt, can, user } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch("/api/backups");
  const [rs, setRs] = useState<string | null>(null);
  const [del, setDel] = useState<string | null>(null);
  if (error) return <ErrorBox msg={error} retry={reload} />;
  return (
    <>
      <PageHeader title={t("Backup & recovery", "النسخ الاحتياطي والاستعادة")} subtitle={t("Full PostgreSQL dumps stored on the server. A safety backup is taken automatically before every restore.", "نسخ كاملة لقاعدة البيانات تُحفظ على الخادم. تؤخذ نسخة أمان تلقائياً قبل كل استعادة.")}
        actions={can("admin.create") && <button className="btn btn-primary" disabled={busy} onClick={async () => { if (await run(() => act("backup.create"), t("Backup created", "تم إنشاء النسخة"))) reload(); }}>{busy ? <span className="spinner" /> : <><Icon name="DatabaseBackup" size={15} />{t("Create backup now", "إنشاء نسخة الآن")}</>}</button>} />
      {loading && !data ? <Loading /> : !data?.rows.length ? <div className="card"><Empty icon="DatabaseBackup" text={t("No backups yet", "لا توجد نسخ احتياطية")} /></div> : (
        <div className="card overflow-x-auto anim-up"><table className="tbl"><thead><tr><th>{t("File", "الملف")}</th><th>{t("Created", "التاريخ")}</th><th className="num">{t("Size", "الحجم")}</th><th /></tr></thead>
          <tbody>{data.rows.map((b: any) => <tr key={b.name}><td dir="ltr" className="font-semibold">{b.name}</td><td>{dt(b.createdAt)}</td><td className="num">{(b.size / 1024).toFixed(0)} KB</td>
            <td className="text-end whitespace-nowrap">{can("admin.export") && <a className="btn btn-sm" href={`/api/backups/${b.name}`}><Icon name="Download" size={15} /></a>}{user?.roleKey === "super_admin" && <button className="btn btn-sm ms-1" onClick={() => setRs(b.name)}><Icon name="RotateCcw" size={15} />{t("Restore", "استعادة")}</button>}{can("admin.delete") && <button className="btn btn-sm btn-danger ms-1" onClick={() => setDel(b.name)}><Icon name="Trash2" size={15} /></button>}</td></tr>)}</tbody></table></div>)}
      <Confirm open={!!rs} text={t("Restore the database from this backup? Current data will be replaced (a safety backup is taken first).", "استعادة قاعدة البيانات من هذه النسخة؟ ستُستبدل البيانات الحالية (تؤخذ نسخة أمان أولاً).")} onNo={() => setRs(null)} onYes={async () => { const name = rs; setRs(null); if (await run(() => act("backup.restore", { name }), t("Database restored", "تمت الاستعادة"))) setTimeout(() => window.location.reload(), 800); }} />
      <Confirm open={!!del} text={t("Delete this backup file?", "حذف ملف النسخة؟")} onNo={() => setDel(null)} onYes={async () => { const name = del; setDel(null); if (await run(() => act("backup.delete", { name }))) reload(); }} />
    </>
  );
}

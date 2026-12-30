"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/i18n";
import { RES, type F, type R } from "@/lib/resources";
import { CUSTOM_ENTITY_KEYS, cfLabel, type CustomFieldDef } from "@/lib/customize";
import { call, Field, useDebounced, useRun } from "@/components/ui";
import { Icon } from "@/components/icons";

export function RefSelect({ res, value, onChange, disabled, placeholder }: { res: string; value: number | null | undefined; onChange: (v: number | null) => void; disabled?: boolean; placeholder?: string }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 250);
  const [opts, setOpts] = useState<{ id: number; label: string }[]>([]);
  const [label, setLabel] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!value) { setLabel(""); return; }
    call(`/api/options/${res}?ids=${value}`).then((d) => setLabel(d.options[0]?.label ?? "")).catch(() => {});
  }, [value, res]);
  useEffect(() => {
    if (!open) return;
    call(`/api/options/${res}?q=${encodeURIComponent(dq)}`).then((d) => setOpts(d.options)).catch(() => {});
  }, [open, dq, res]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div className="relative" ref={box}>
      <div className="relative">
        <input className="inp pe-8" disabled={disabled} value={open ? q : label} placeholder={placeholder ?? t("Select…", "اختر…")} onFocus={() => { setOpen(true); setQ(""); }} onChange={(e) => setQ(e.target.value)} />
        {value ? <button type="button" disabled={disabled} className="absolute end-2 top-1/2 -translate-y-1/2 text-muted hover:text-bad px-1" onClick={() => { onChange(null); setLabel(""); }}><Icon name="X" size={14} /></button> : <span className="absolute end-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"><Icon name="ChevronDown" size={16} /></span>}
      </div>
      {open && (
        <div className="absolute z-30 mt-1 w-full max-h-60 overflow-auto rounded-[10px] border border-line bg-card shadow-xl anim-in">
          {opts.length === 0 && <div className="p-3 text-muted text-sm">{t("No results", "لا نتائج")}</div>}
          {opts.map((o) => <button type="button" key={o.id} className={`block w-full text-start px-3 py-2 text-sm hover:bg-sun-50 ${o.id === value ? "bg-sun-50 font-semibold" : ""}`} onClick={() => { onChange(o.id); setLabel(o.label); setOpen(false); }}>{o.label}</button>)}
        </div>
      )}
    </div>
  );
}

function MultiRef({ res, value, onChange }: { res: string; value: number[]; onChange: (v: number[]) => void }) {
  const [names, setNames] = useState<Record<number, string>>({});
  useEffect(() => {
    if (!value.length) return;
    call(`/api/options/${res}?ids=${value.join(",")}`).then((d) => setNames(Object.fromEntries(d.options.map((o: any) => [o.id, o.label])))).catch(() => {});
  }, [value, res]);
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 mb-2">{value.map((id) => <span key={id} className="badge b-blue">{names[id] ?? id}<button type="button" className="ms-1" onClick={() => onChange(value.filter((x) => x !== id))}><Icon name="X" size={12} /></button></span>)}</div>
      <RefSelect res={res} value={null} onChange={(v) => v && !value.includes(v) && onChange([...value, v])} />
    </div>
  );
}

export const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso); if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function FieldInput({ f, value, onChange, disabled }: { f: F; value: any; onChange: (v: any) => void; disabled?: boolean }) {
  const { w, l } = useApp();
  switch (f.t) {
    case "textarea": return <textarea className="inp" value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} />;
    case "select": return (
      <select className="inp" value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {!f.req && <option value="">—</option>}
        {f.opts!.map((o) => <option key={o} value={o}>{w(o)}</option>)}
      </select>
    );
    case "ref": return <RefSelect res={f.ref!} value={value} onChange={onChange} disabled={disabled} />;
    case "ids": return <MultiRef res={f.ref!} value={Array.isArray(value) ? value : []} onChange={onChange} />;
    case "bool": return <label className="flex items-center gap-2 min-h-[38px]"><input type="checkbox" className="w-4 h-4" checked={!!value} onChange={(e) => onChange(e.target.checked)} disabled={disabled} /><span className="text-sm">{l(f.l)}</span></label>;
    case "number": case "money": return <input className="inp" type="number" step="any" min={f.min ?? (f.t === "money" ? 0 : undefined)} max={f.max} value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} />;
    case "date": return <input className="inp" type="date" value={value ? String(value).slice(0, 10) : ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} />;
    case "datetime": return <input className="inp" type="datetime-local" value={toLocalInput(value)} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : "")} disabled={disabled} />;
    case "time": return <input className="inp" type="time" value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} />;
    case "email": return <input className="inp" type="email" dir="ltr" value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} />;
    case "tel": return <input className="inp" type="tel" dir="ltr" value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} />;
    default: return <input className="inp" type="text" value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} />;
  }
}

export function initialValues(r: R, row?: any, defaults?: Record<string, any>) {
  const v: Record<string, any> = {};
  for (const f of r.fields) {
    if (row) v[f.k] = row[f.k] ?? (f.t === "ids" ? [] : "");
    else if (defaults && defaults[f.k] !== undefined) v[f.k] = defaults[f.k];
    else if (f.def === "today") v[f.k] = new Date().toISOString().slice(0, 10);
    else if (f.def === "now") v[f.k] = new Date().toISOString();
    else if (f.def !== undefined) v[f.k] = f.def;
    else v[f.k] = f.t === "ids" ? [] : f.t === "bool" ? false : "";
  }
  return v;
}

export function ResourceForm({ resource, row, defaults, onSaved, onCancel }: { resource: string; row?: any; defaults?: Record<string, any>; onSaved: (row: any) => void; onCancel: () => void }) {
  const r = RES[resource];
  const { t, l, user, lang } = useApp();
  // Branch-bound users (non-HQ roles): the Branch field is locked to their
  // own branch — other branches never appear. HQ roles choose freely.
  const branchScoped = user && !["super_admin", "owner", "general_manager"].includes(user.roleKey ?? "")
    ? (user.sessionBranchId ?? user.branchId ?? null) : null;
  const branchLabel = user ? (lang === "ar" ? (user.branchNameAr ?? user.branchName ?? "") : (user.branchName ?? user.branchNameAr ?? "")) : "";
  const [v, setV] = useState(() => { const iv = initialValues(r, row, defaults); if (branchScoped != null && !row && r.fields.some((f) => f.k === "branchId")) iv.branchId = branchScoped; return iv; });
  const { run, busy } = useRun();
  const supportsCf = (CUSTOM_ENTITY_KEYS as readonly string[]).includes(resource);
  const [cfDefs, setCfDefs] = useState<CustomFieldDef[]>([]);
  const [cfVals, setCfVals] = useState<Record<string, any>>(() => (row?.customValues ?? {}) as Record<string, any>);
  useEffect(() => {
    if (!supportsCf) return;
    call(`/api/custom-fields?entity=${resource}`).then((d) => setCfDefs(d.defs ?? [])).catch(() => {});
  }, [supportsCf, resource]);
  const fields = r.fields.filter((f) => !f.ro && !f.hide);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: Record<string, any> = {};
    for (const f of fields) body[f.k] = v[f.k];
    if (defaults) for (const k of Object.keys(defaults)) if (r.fields.find((f) => f.k === k && f.hide)) body[k] = defaults[k];
    if (supportsCf && cfDefs.length) body.custom = cfVals;
    const res = await run(() => row ? call(`/api/r/${resource}/${row.id}`, "PATCH", body) : call(`/api/r/${resource}`, "POST", body), t("Saved successfully", "تم الحفظ بنجاح"));
    if (res) onSaved(res.row ?? res);
  };
  return (
    <form onSubmit={submit}>
      <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5">
        {fields.map((f) => (
          <Field key={f.k} label={f.t === "bool" ? "" : l(f.l)} req={f.req} wide={f.wide || f.t === "textarea" || f.t === "ids"}>
            {f.k === "branchId" && branchScoped != null ? (
              <select className="inp" value={branchScoped} disabled title={t("Your branch — locked to your account", "فرعك — مقفل على حسابك")}>
                <option value={branchScoped}>{branchLabel || t("My branch", "فرعي")}</option>
              </select>
            ) : (
              <FieldInput f={f} value={v[f.k]} onChange={(x) => setV((s) => ({ ...s, [f.k]: x }))} />
            )}
          </Field>
        ))}
      </div>
      {supportsCf && cfDefs.length > 0 && (<>
        <div className="font-bold mt-6 mb-3 text-[14px]">{t("Additional fields", "حقول إضافية")}</div>
        <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5">
          {cfDefs.map((d) => {
            const pseudo: F = { k: `cf_${d.id}`, l: cfLabel(d), t: d.type === "textarea" ? "textarea" : d.type, opts: d.options, req: d.required, wide: d.type === "textarea" };
            return (<Field key={d.id} label={d.type === "bool" ? "" : l(pseudo.l)} req={d.required} wide={d.type === "textarea"}>
              <FieldInput f={pseudo} value={cfVals[`cf_${d.id}`]} onChange={(x) => setCfVals((s2) => ({ ...s2, [`cf_${d.id}`]: x }))} />
            </Field>);
          })}
        </div>
      </>)}
      <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-line">
        <button type="button" className="btn" onClick={onCancel}>{t("Cancel", "إلغاء")}</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : t("Save", "حفظ")}</button>
      </div>
    </form>
  );
}

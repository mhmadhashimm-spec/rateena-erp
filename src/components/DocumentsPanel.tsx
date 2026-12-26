"use client";
import { useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { call, Confirm, Empty, Loading, Modal, useDebounced, useFetch, useRun, Badge, Field } from "@/components/ui";
import { ROLE_DEFS } from "@/lib/rbac";

const CATS = ["contract", "quotation", "invoice", "drawing", "report", "warranty", "photo", "supplier", "customer", "other"];
const size = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

export function DocumentsPanel({ entityType, entityId, defaultCategory }: { entityType?: string; entityId?: number; defaultCategory?: string }) {
  const { t, l, w, can, dt } = useApp();
  const { run, busy } = useRun();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const dq = useDebounced(q);
  const sp = new URLSearchParams();
  if (dq) sp.set("q", dq); if (cat) sp.set("category", cat);
  if (entityType) { sp.set("entityType", entityType); sp.set("entityId", String(entityId)); }
  const { data, loading, reload, error } = useFetch(`/api/documents?${sp}`);
  const [up, setUp] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState<any>({ title: "", category: defaultCategory ?? "other", tags: "", roles: [] as string[] });
  const [del, setDel] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  const upload = async () => {
    if (!file) return;
    const fd = new FormData();
    fd.set("file", file); fd.set("title", form.title || file.name); fd.set("category", form.category); fd.set("tags", form.tags); fd.set("allowedRoles", form.roles.join(","));
    if (entityType) { fd.set("entityType", entityType); fd.set("entityId", String(entityId)); }
    const res = await run(async () => { const r = await fetch("/api/documents", { method: "POST", body: fd }); const d = await r.json(); if (!r.ok) throw new Error(d.error); return d; }, t("Uploaded", "تم الرفع"));
    if (res) { setUp(false); setFile(null); setForm({ title: "", category: defaultCategory ?? "other", tags: "", roles: [] }); reload(); }
  };
  return (
    <div className={entityType ? "" : "card"}>
      <div className="flex flex-wrap gap-2 items-center p-3 border-b border-line">
        <input className="inp max-w-xs" placeholder={t("Search documents…", "بحث في المستندات…")} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="inp w-auto" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">{t("All categories", "كل التصنيفات")}</option>{CATS.map((c) => <option key={c} value={c}>{w(c)}</option>)}</select>
        {can("documents.create") && <button className="btn btn-primary btn-sm ms-auto" onClick={() => setUp(true)}>⇪ {t("Upload", "رفع مستند")}</button>}
      </div>
      {error ? <div className="p-4 text-bad">{error}</div> : loading && !data ? <Loading /> : !data?.rows.length ? <Empty icon="FolderOpen" /> : (
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Title", "العنوان")}</th><th>{t("Category", "التصنيف")}</th><th>{t("Size", "الحجم")}</th><th>{t("Access", "الوصول")}</th><th>{t("Uploaded", "رُفع")}</th><th /></tr></thead>
          <tbody>{data.rows.map((d: any) => (
            <tr key={d.id}>
              <td><div className="font-semibold">{d.title}</div><div className="text-xs text-muted" dir="ltr">{d.fileName}</div></td>
              <td><Badge v={d.category} tone="blue" /></td><td className="tabular-nums">{size(d.size)}</td>
              <td>{d.accessLevel === "all" ? <Badge v="all" tone="gray" /> : <span className="badge b-amber" title={d.allowedRoles.join(", ")}><Icon name="Lock" size={12} />{d.allowedRoles.length}</span>}</td>
              <td className="text-xs text-muted">{d.uploader}<br />{dt(d.createdAt)}</td>
              <td className="whitespace-nowrap text-end">
                {/^image\//.test(d.mimeType ?? "") && <button className="btn btn-sm" onClick={() => setView(d)}>👁</button>}
                <a className="btn btn-sm ms-1" href={`/api/documents/${d.id}`}><Icon name="Download" size={15} /></a>
                {can("documents.delete") && <button className="btn btn-sm btn-danger ms-1" onClick={() => setDel(d)}><Icon name="Trash2" size={15} /></button>}
              </td>
            </tr>))}</tbody></table></div>
      )}
      <Modal open={up} onClose={() => setUp(false)} title={t("Upload document", "رفع مستند")} footer={<><button className="btn" onClick={() => setUp(false)}>{t("Cancel", "إلغاء")}</button><button className="btn btn-primary" disabled={!file || busy} onClick={upload}>{busy ? <span className="spinner" /> : t("Upload", "رفع")}</button></>}>
        <div className="space-y-3.5">
          <Field label={t("File (max 25 MB)", "الملف (حتى 25 ميجا)")} req><input className="inp" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
          <Field label={t("Title", "العنوان")}><input className="inp" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Category", "التصنيف")}><select className="inp" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATS.map((c) => <option key={c} value={c}>{w(c)}</option>)}</select></Field>
            <Field label={t("Tags", "وسوم")}><input className="inp" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></Field>
          </div>
          <Field label={t("Restrict access to roles (empty = everyone with document access)", "تقييد الوصول لأدوار محددة (فارغ = كل من لديه صلاحية المستندات)")}>
            <div className="flex flex-wrap gap-1.5">{ROLE_DEFS.map((r) => <label key={r.key} className={`badge cursor-pointer ${form.roles.includes(r.key) ? "b-amber" : "b-gray"}`}><input type="checkbox" className="hidden" checked={form.roles.includes(r.key)} onChange={() => setForm({ ...form, roles: form.roles.includes(r.key) ? form.roles.filter((x: string) => x !== r.key) : [...form.roles, r.key] })} />{l([r.name, r.nameAr])}</label>)}</div>
          </Field>
        </div>
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} wide title={view?.title}>{view && /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/documents/${view.id}?inline=1`} alt={view.title} className="max-h-[70vh] mx-auto rounded-lg" />}</Modal>
      <Confirm open={!!del} text={t("Delete this document?", "حذف هذا المستند؟")} onNo={() => setDel(null)} onYes={async () => { const id = del.id; setDel(null); if (await run(() => call(`/api/documents/${id}`, "DELETE"), t("Deleted", "تم الحذف"))) reload(); }} />
    </div>
  );
}

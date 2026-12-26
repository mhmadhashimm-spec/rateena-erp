"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { act, Badge, Empty, ErrorBox, Field, Loading, PageHeader, useDebounced, useFetch, useRun } from "@/components/ui";
import { RefSelect } from "@/components/FormFields";
import { StockMoveModal } from "@/components/modals";
import { RES } from "@/lib/resources";

const CATS = RES.products.fields.find((f) => f.k === "category")!.opts!;

export function StockBalances() {
  const { t, w, n, money, can } = useApp();
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [cat, setCat] = useState(""); const [wh, setWh] = useState<number | null>(null); const [low, setLow] = useState(false);
  const [mv, setMv] = useState<any>(null);
  const url = `/api/stock?${new URLSearchParams({ q: dq, category: cat, ...(wh ? { warehouseId: String(wh) } : {}), ...(low ? { low: "1" } : {}) })}`;
  const { data, error, loading, reload } = useFetch(url);
  const rows = data?.rows ?? [];
  const value = rows.reduce((s: number, r: any) => s + r.qty * r.costPrice, 0);
  return (
    <>
      <PageHeader title={t("Stock balances", "أرصدة المخزون")} subtitle={`${t("Inventory value", "قيمة المخزون")}: ${money(value)}`} actions={can("inventory.create") && <button className="btn btn-primary" onClick={() => setMv({})}><Icon name="ArrowLeftRight" size={15} />{t("Stock movement", "حركة مخزون")}</button>} />
      <div className="card anim-up">
        <div className="flex flex-wrap gap-2 items-center p-3 border-b border-line">
          <input className="inp max-w-xs" placeholder={t("Search SKU / name / brand…", "بحث بالرمز / الاسم / الماركة…")} value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="inp w-auto" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">{t("All categories", "كل الفئات")}</option>{CATS.map((c) => <option key={c} value={c}>{w(c)}</option>)}</select>
          <div className="w-52"><RefSelect res="warehouses" value={wh} onChange={setWh} placeholder={t("All warehouses", "كل المستودعات")} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#248a18] w-4 h-4" checked={low} onChange={(e) => setLow(e.target.checked)} />{t("Low stock only", "المنخفض فقط")}</label>
        </div>
        {error ? <ErrorBox msg={error} retry={reload} /> : loading && !data ? <Loading /> : !rows.length ? <Empty text={t("No products. Add products first.", "لا توجد منتجات. أضف منتجات أولاً.")} /> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>SKU</th><th>{t("Product", "المنتج")}</th><th>{t("Category", "الفئة")}</th><th className="num">{t("On hand", "المتوفر")}</th><th>{t("By warehouse", "حسب المستودع")}</th><th className="num">{t("Reorder", "حد الطلب")}</th><th className="num">{t("Value", "القيمة")}</th><th>{t("State", "الحالة")}</th><th /></tr></thead>
            <tbody>{rows.map((r: any) => { const isLow = r.reorderLevel > 0 && r.totalQty <= r.reorderLevel; return (
              <tr key={r.id} className={isLow ? "bg-red-50/50" : ""}><td className="font-semibold" dir="ltr">{r.sku}</td><td>{r.name}</td><td><Badge v={r.category} tone="blue" /></td>
                <td className={`num font-bold ${isLow ? "text-bad" : ""}`}>{n(r.qty, 2)} <span className="text-xs text-muted font-normal">{r.unit}</span></td>
                <td><div className="flex flex-wrap gap-1">{Object.entries(r.byWarehouse as Record<string, number>).map(([k, v]) => <span key={k} className="badge b-gray">{k}: {v}</span>)}</div></td>
                <td className="num">{r.reorderLevel || "—"}</td><td className="num">{money(r.qty * r.costPrice)}</td><td>{isLow ? <Badge v="low_stock" /> : <Badge v="ok" />}</td>
                <td>{can("inventory.create") && <button className="btn btn-sm" onClick={() => setMv({ productId: r.id })} title={t("Stock movement", "حركة مخزون")}><Icon name="ArrowLeftRight" size={15} /></button>}</td></tr>); })}</tbody></table></div>)}
      </div>
      {mv && <StockMoveModal open onClose={() => setMv(null)} defaults={mv} onDone={reload} />}
    </>
  );
}

export function StockCount() {
  const { t, n } = useApp();
  const router = useRouter();
  const { run, busy } = useRun();
  const [wh, setWh] = useState<number | null>(null);
  const [counted, setCounted] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState("");
  const { data, loading } = useFetch(wh ? `/api/stock?warehouseId=${wh}` : null);
  useEffect(() => setCounted({}), [wh]);
  const rows: any[] = data?.rows ?? [];
  const entered = Object.entries(counted).filter(([, v]) => v !== "");
  return (
    <>
      <PageHeader title={t("Stock count", "جرد المخزون")} subtitle={t("Enter the physically counted quantity. Differences are posted as stock adjustments and journal entries.", "أدخل الكمية المجرودة فعلياً. تُرحّل الفروقات كتسويات مخزون وقيود محاسبية.")} />
      <div className="card card-pad mb-4 grid sm:grid-cols-2 gap-3"><Field label={t("Warehouse", "المستودع")} req><RefSelect res="warehouses" value={wh} onChange={setWh} /></Field><Field label={t("Notes", "ملاحظات")}><input className="inp" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>
      {wh && (loading && !data ? <Loading /> : (
        <div className="card anim-up"><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>SKU</th><th>{t("Product", "المنتج")}</th><th className="num">{t("System qty", "كمية النظام")}</th><th className="w-40">{t("Counted", "المجرود")}</th><th className="num">{t("Difference", "الفرق")}</th></tr></thead>
          <tbody>{rows.map((r) => { const c = counted[r.id]; const diff = c === undefined || c === "" ? null : Number(c) - r.qty; return (
            <tr key={r.id}><td dir="ltr" className="font-semibold">{r.sku}</td><td>{r.name}</td><td className="num">{n(r.qty, 2)}</td><td><input className="inp" type="number" min="0" step="any" value={c ?? ""} onChange={(e) => setCounted({ ...counted, [r.id]: e.target.value })} /></td>
              <td className={`num font-bold ${diff ? (diff < 0 ? "text-bad" : "text-ok") : ""}`}>{diff == null ? "—" : (diff > 0 ? "+" : "") + n(diff, 2)}</td></tr>); })}</tbody></table></div>
          <div className="p-3 border-t border-line flex justify-end"><button className="btn btn-primary" disabled={busy || !entered.length} onClick={async () => {
            const x = await run(() => act("count.submit", { warehouseId: wh, notes, lines: entered.map(([k, v]) => ({ productId: Number(k), countedQty: v })) }), t("Stock count posted", "تم ترحيل الجرد")); if (x) router.push("/r/stock_counts");
          }}>{busy ? <span className="spinner" /> : t("Post count & adjust stock", "ترحيل الجرد وتسوية المخزون")} ({entered.length})</button></div></div>))}
    </>
  );
}

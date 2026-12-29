"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { act, call, Field, PageHeader, useRun } from "@/components/ui";
import { RefSelect } from "@/components/FormFields";

type QLine = { productId: number | null; description: string; quantity: any; unitPrice: any; discountPct: any; listPrice?: any; trackSerial?: boolean; serialsText?: string; priceCurrency?: string | null; origPrice?: any };
const r2 = (n: number) => Math.round(n * 100) / 100;
const emptyLine = (): QLine => ({ productId: null, description: "", quantity: 1, unitPrice: 0, discountPct: 0, serialsText: "" });

/**
 * Quick cash sale for walk-in customers: pick products, (optionally) note the
 * customer's name/phone for warranty, choose the warehouse + cash/bank
 * account — the server creates the invoice on the branch walk-in customer,
 * issues it, records full payment and issues stock with serials.
 */
export function QuickSale() {
  const { t, money, user, fxRate, aedRate, fxBasis, currency } = useApp();
  // Convert a product price (entered in its own currency) into document currency at today's board rate.
  // Pricing basis: "per" = product's own currency rate; "USD"/"AED" = single chosen basis rate.
  const conv = (amt: any, pc?: string | null) => {
    const a = Number(amt) || 0;
    const pcu = (pc || currency || "USD").toUpperCase();
    const dcu = (currency || "USD").toUpperCase();
    if (pcu === dcu) return r2(a);
    const rate = (c: string) => (c === "SDG" ? 1 : c === "USD" ? fxRate : c === "AED" ? aedRate : 0);
    const t1 = pcu === "SDG" ? 1 : fxBasis === "USD" ? fxRate : fxBasis === "AED" ? aedRate : rate(pcu);
    const t2 = rate(dcu);
    return !t1 || !t2 ? r2(a) : r2(a * (t1 / t2));
  };
  const { run, busy } = useRun();
  const router = useRouter();
  const [lines, setLines] = useState<QLine[]>([emptyLine()]);
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [method, setMethod] = useState("cash");
  const [walkinName, setWalkinName] = useState("");
  const [walkinPhone, setWalkinPhone] = useState("");
  const [discountAmount, setDiscountAmount] = useState<any>(0);
  const [done, setDone] = useState<{ id: number; number: string } | null>(null);

  useEffect(() => {
    call("/api/cash-accounts")
      .then((d: any) => {
        const accs = d.accounts ?? [];
        setAccounts(accs);
        const def = accs.find((a: any) => a.subtype === "cash") ?? accs[0];
        if (def) setAccountId(def.id);
      })
      .catch(() => {});
  }, []);

  const unlimited = !!user?.perms?.includes("*");
  const upd = (i: number, p: Partial<QLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const pick = async (i: number, pid: number | null) => {
    if (!pid) return upd(i, { productId: null, listPrice: null, trackSerial: false });
    const d = await call(`/api/r/products/${pid}`);
    const p = d.row;
    const converted = conv(p.salePrice, p.priceCurrency);
    upd(i, { productId: pid, description: `${p.name} (${p.sku})`, unitPrice: converted, listPrice: converted, trackSerial: !!p.trackSerial, priceCurrency: p.priceCurrency ?? null, origPrice: p.salePrice });
  };
  const band = (l: QLine) => {
    if (unlimited || l.listPrice == null) return null;
    const list = Number(l.listPrice);
    const cap = r2(list * (1 + Number(user?.priceIncreasePct ?? 0) / 100));
    const eff = Number(l.unitPrice) * (1 - Number(l.discountPct ?? 0) / 100);
    return { list, cap, bad: eff < list - 0.005 || eff > cap + 0.005 };
  };

  const subtotal = lines.reduce((s, l) => s + r2(Number(l.quantity) * Number(l.unitPrice) * (1 - Number(l.discountPct ?? 0) / 100)), 0);
  const total = r2(Math.max(0, subtotal - Number(discountAmount || 0)));
  const valid = warehouseId != null && accountId != null && lines.some((l) => l.productId && Number(l.quantity) > 0) && lines.every((l) => l.productId && Number(l.quantity) > 0 && l.description.trim());

  const submit = async () => {
    const body = {
      warehouseId, accountId, method, walkinName: walkinName.trim() || undefined, walkinPhone: walkinPhone.trim() || undefined,
      discountAmount: Number(discountAmount || 0),
      lines: lines.map((l) => ({
        productId: l.productId, description: l.description, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice),
        discountPct: Number(l.discountPct ?? 0),
        serials: l.trackSerial ? String(l.serialsText ?? "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean) : [],
      })),
    };
    const x = await run(() => act("sale.quickCash", body), t("Cash sale completed", "تم إتمام البيع النقدي"));
    if (x) setDone(x);
  };

  const reset = () => {
    setLines([emptyLine()]); setWalkinName(""); setWalkinPhone(""); setDiscountAmount(0); setDone(null);
  };

  return (
    <>
      <PageHeader title={t("Quick cash sale", "بيع سريع نقدي")} subtitle={t("Walk-in sale of products with full cash payment — no customer record needed. Name and phone are optional (for warranty).", "بيع منتجات لعميل عابر بدفع كامل نقدًا — بدون إنشاء بطاقة عميل. الاسم والهاتف اختياريان (للضمان).")} />
      {done ? (
        <div className="card card-pad anim-up text-center py-8">
          <div className="flex justify-center mb-3"><span className="badge b-green !text-[13px] !px-3 !py-1.5">{t("Sale completed", "تم البيع بنجاح")}</span></div>
          <div className="text-lg font-bold mb-1">{t("Invoice", "الفاتورة")} {done.number}</div>
          <p className="text-sm text-muted mb-5">{t("Issued, fully paid in cash, and stock issued (including serials where tracked).", "أُصدرت ودُفعت كاملاً نقدًا وصُرف المخزون (مع السيريالات عند تتبّعها).")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button className="btn btn-primary" onClick={() => router.push(`/r/invoices/${done.id}`)}><Icon name="Receipt" size={16} />{t("Open invoice", "فتح الفاتورة")}</button>
            <button className="btn" onClick={reset}><Icon name="Plus" size={16} />{t("New quick sale", "بيع سريع جديد")}</button>
          </div>
        </div>
      ) : (
        <div className="grid xl:grid-cols-[1fr_320px] gap-4 items-start">
          <div className="card card-pad anim-up">
            <div className="overflow-x-auto">
              <table className="tbl min-w-[720px]">
                <thead><tr><th className="w-60">{t("Product", "المنتج")}</th><th className="w-20">{t("Qty", "الكمية")}</th><th className="w-32">{t("Unit price", "سعر الوحدة")}</th><th className="w-20">{t("Disc. %", "خصم %")}</th><th className="text-end">{t("Total", "الإجمالي")}</th><th className="w-10" /></tr></thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i}>
                      <td>
                        <RefSelect res="products" value={l.productId} onChange={(v) => pick(i, v)} placeholder={t("Product", "المنتج")} />
                        {l.trackSerial && <textarea className="inp mt-2" dir="ltr" rows={2} placeholder={t("Serial numbers (one per unit)", "الأرقام التسلسلية (رقم لكل وحدة)")} value={l.serialsText ?? ""} onChange={(e) => upd(i, { serialsText: e.target.value })} />}
                      </td>
                      <td><input className="inp" type="number" step="any" min="0" value={l.quantity} onChange={(e) => upd(i, { quantity: e.target.value })} /></td>
                      <td>
                        <input className="inp" type="number" step="any" min="0" value={l.unitPrice} onChange={(e) => upd(i, { unitPrice: e.target.value })} />
                        {band(l) && <div className={`text-[11px] mt-1 leading-snug ${band(l)!.bad ? "text-bad font-semibold" : "text-muted"}`}>{t("List", "الأساسي")}: {money(band(l)!.list)} · {t("Your max", "حدك الأعلى")}: {money(band(l)!.cap)}</div>}
                        {l.priceCurrency && l.priceCurrency.toUpperCase() !== currency.toUpperCase() && l.origPrice != null && <div className="text-[11px] mt-1 leading-snug text-muted">{t("Entered", "مدخل بـ")} {l.origPrice} {l.priceCurrency} → {money(l.unitPrice)} ({t("at today's rate", "بسعر اليوم")})</div>}
                      </td>
                      <td><input className="inp" type="number" step="any" min="0" max="100" value={l.discountPct} onChange={(e) => upd(i, { discountPct: e.target.value })} /></td>
                      <td className="num font-semibold text-end">{money(r2(Number(l.quantity) * Number(l.unitPrice) * (1 - Number(l.discountPct ?? 0) / 100)) || 0)}</td>
                      <td><button className="btn btn-sm btn-icon border-0 text-bad" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Icon name="X" size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="btn btn-sm mt-3" onClick={() => setLines([...lines, emptyLine()])}>+ {t("Add product", "إضافة منتج")}</button>
          </div>
          <div className="card card-pad space-y-3 anim-up">
            <Field label={t("Warehouse (stock issues from here)", "المستودع (يُصرف منه المخزون)")} req><RefSelect res="warehouses" value={warehouseId} onChange={setWarehouseId} /></Field>
            <Field label={t("Receive payment into", "استلام الدفع في")} req>
              <select className="inp" value={accountId ?? ""} onChange={(e) => setAccountId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">—</option>
                {accounts.map((a: any) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
              </select>
            </Field>
            <Field label={t("Payment method", "طريقة الدفع")}>
              <select className="inp" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">{t("Cash", "نقدًا")}</option>
                <option value="bank_transfer">{t("Bank transfer", "تحويل بنكي")}</option>
              </select>
            </Field>
            <Field label={t("Customer name — optional (warranty)", "اسم العميل — اختياري (للضمان)")}><input className="inp" value={walkinName} onChange={(e) => setWalkinName(e.target.value)} /></Field>
            <Field label={t("Customer phone — optional", "هاتف العميل — اختياري")}><input className="inp" dir="ltr" value={walkinPhone} onChange={(e) => setWalkinPhone(e.target.value)} /></Field>
            <Field label={t("Overall discount", "خصم إجمالي")}><input className="inp" type="number" min="0" step="any" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} /></Field>
            <div className="border-t border-line pt-3 space-y-1.5">
              <div className="flex justify-between text-[13px]"><span className="text-muted">{t("Subtotal", "المجموع")}</span><b className="tabular-nums">{money(subtotal)}</b></div>
              <div className="flex justify-between text-lg"><b>{t("Total to pay (cash)", "المبلغ المستلم نقدًا")}</b><b className="tabular-nums">{money(total)}</b></div>
            </div>
            <button className="btn btn-primary w-full !min-h-[44px]" disabled={busy || !valid} onClick={submit}>
              {busy ? <span className="spinner" /> : <><Icon name="Banknote" size={17} />{t("Complete sale", "إتمام البيع")}</>}
            </button>
            {!valid && <p className="text-[12px] text-muted text-center">{t("Choose the warehouse and add at least one product.", "اختر المستودع وأضف منتجًا واحدًا على الأقل.")}</p>}
          </div>
        </div>
      )}
    </>
  );
}

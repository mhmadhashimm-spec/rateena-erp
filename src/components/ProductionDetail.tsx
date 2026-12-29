"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { RES } from "@/lib/resources";
import { act, Badge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Progress, useFetch, useRun } from "@/components/ui";
import { History } from "@/components/GenericDetail";

const r2 = (n: number) => Math.round(n * 100) / 100;
const splitSerials = (s: string) => s.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);

/**
 * Manufacturing order page: BOM requirements vs available stock, issue
 * materials to WIP, receive finished goods at BOM cost, or cancel (returned
 * materials go back to stock). Server actions: production.issue/receive/cancel.
 */
export function ProductionDetail({ id }: { id: number }) {
  const { t, l, can, money, n, dt } = useApp();
  const { run, busy } = useRun();
  const { data, error, loading, reload } = useFetch(`/api/r/production_orders/${id}`);
  const row = data?.row;
  const boms = useFetch(row ? `/api/r/product_boms?pageSize=200` : null);
  const stock = useFetch(row ? `/api/stock?warehouseId=${row.warehouseId}` : null);
  const [receiveQty, setReceiveQty] = useState<any>("");
  const [finishedSerials, setFinishedSerials] = useState("");
  const [serialInputs, setSerialInputs] = useState<Record<number, string>>({});
  const [confirmCancel, setConfirmCancel] = useState(false);

  const stockById = useMemo(() => {
    const m = new Map<number, any>();
    for (const r of stock.data?.rows ?? []) m.set(Number(r.id), r);
    return m;
  }, [stock.data]);
  const bomLines = useMemo(
    () => (boms.data?.rows ?? []).filter((b: any) => Number(b.productId) === Number(row?.productId)),
    [boms.data, row?.productId],
  );

  if (error) return <ErrorBox msg={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  if (!row) return <Loading />;

  const planned = Number(row.quantity) || 0;
  const produced = Number(row.producedQty) || 0;
  const remaining = r2(planned - produced);
  const finished = stockById.get(Number(row.productId));
  const bomCostPerUnit = bomLines.reduce((s: number, b: any) => s + Number(b.quantity) * (Number(stockById.get(Number(b.componentId))?.costPrice) || 0), 0);
  const shortage = bomLines.some((b: any) => {
    const need = Number(b.quantity) * planned;
    const avail = Number(stockById.get(Number(b.componentId))?.qty) || 0;
    return avail < need - 0.0005;
  });
  const canIssue = can("inventory.update") && row.status === "draft";
  const canReceive = can("inventory.create") && row.status === "in_progress";
  const canCancel = can("inventory.update") && (row.status === "draft" || row.status === "in_progress") && produced === 0;

  const doIssue = async () => {
    const serialsByProduct: Record<string, string[]> = {};
    for (const b of bomLines) {
      const txt = serialInputs[Number(b.componentId)];
      if (txt) serialsByProduct[String(b.componentId)] = splitSerials(txt);
    }
    if (await run(() => act("production.issue", { orderId: id, serialsByProduct }), t("Materials issued to production", "تم صرف الخامات للتصنيع"))) reload();
  };
  const doReceive = async () => {
    const qty = Number(receiveQty);
    if (!(qty > 0)) return;
    if (await run(() => act("production.receive", { orderId: id, qty, serials: finishedSerials }), t("Finished goods received", "تم استلام المنتج التام"))) {
      setReceiveQty(""); setFinishedSerials(""); reload();
    }
  };
  const doCancel = async () => {
    setConfirmCancel(false);
    if (await run(() => act("production.cancel", { orderId: id }), t("Production order cancelled", "تم إلغاء أمر التصنيع"))) reload();
  };

  return (
    <>
      <PageHeader
        back={<Link href="/r/production_orders" className="text-[13px] text-muted hover:text-txt">{l(RES.production_orders.title)} ‹</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{row.number} <Badge v={row.status} /></span>}
        subtitle={<>{data.refs?.productId?.[row.productId]} · {data.refs?.warehouseId?.[row.warehouseId]} · {dt(row.createdAt)}</>}
        actions={<>{canCancel && <button className="btn btn-sm text-bad" disabled={busy} onClick={() => setConfirmCancel(true)}><Icon name="X" size={15} />{t("Cancel order", "إلغاء الأمر")}</button>}</>}
      />

      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        {[
          [t("Planned qty", "الكمية المخططة"), n(planned, 3)],
          [t("Produced", "المُنتج"), n(produced, 3)],
          [t("Remaining", "المتبقي"), n(remaining, 3)],
          [t("Materials cost", "تكلفة الخامات"), money(row.materialCost)],
          [t("Unit cost (finished)", "تكلفة الوحدة التامة"), money(row.unitCost)],
        ].map(([label, value]) => (
          <div key={label} className="card card-pad !py-3">
            <div className="text-[12px] text-muted">{label}</div>
            <div className="text-[18px] font-extrabold mt-0.5">{value}</div>
          </div>
        ))}
      </div>

      <div className="card card-pad mb-4 anim-up">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <div className="font-bold">{t("Progress", "نسبة الإنجاز")}</div>
          <div className="w-56"><Progress value={planned > 0 ? Math.round((produced / planned) * 100) : 0} /></div>
        </div>
        <div className="text-[13px] text-muted">
          {t("Finished product", "المنتج التام")}: <b className="text-txt">{data.refs?.productId?.[row.productId]}</b>
          {row.dueDate && <> · {t("Due", "الاستلام")} {dt(row.dueDate)}</>}
          {row.notes && <> · {row.notes}</>}
        </div>
        {row.status === "in_progress" && <div className="text-[13px] text-muted mt-1">{t("Materials were issued at their average cost; finished units are received into stock at the order unit cost above.", "صُرفت الخامات بمتوسط تكلفتها؛ وتُستلم الوحدات التامة في المخزون بتكلفة الوحدة أعلاه.")}</div>}
      </div>

      <div className="card card-pad mb-4 anim-up">
        <div className="font-bold mb-3">{t("Bill of materials (components)", "قائمة المواد (المكونات)")}</div>
        {bomLines.length === 0 ? (
          <Empty text={t("No BOM defined for this product yet — add components from Inventory › Manufacturing BOMs.", "لا توجد قائمة مواد لهذا المنتج بعد — أضف المكونات من المخزون › مكونات التصنيع (BOM).")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl min-w-[720px]">
              <thead><tr>
                <th>{t("Component", "المكوّن")}</th><th>{t("Per unit", "لكل وحدة")}</th><th>{t("Needed", "المطلوب")}</th>
                <th>{t("Available", "المتاح")}</th><th>{t("Unit cost", "تكلفة الوحدة")}</th><th className="text-end">{t("Line cost", "تكلفة البند")}</th>
              </tr></thead>
              <tbody>
                {bomLines.map((b: any) => {
                  const comp = stockById.get(Number(b.componentId));
                  const need = r2(Number(b.quantity) * planned);
                  const avail = Number(comp?.qty) || 0;
                  const short = row.status === "draft" && avail < need - 0.0005;
                  return (
                    <tr key={b.id}>
                      <td className="font-semibold">{comp ? `${comp.name} (${comp.sku})` : `#${b.componentId}`}{comp?.trackSerial && <span className="badge ms-2">{t("serial-tracked", "بتتبع تسلسلي")}</span>}</td>
                      <td>{n(Number(b.quantity), 3)} {comp?.unit ?? ""}</td>
                      <td>{n(need, 3)}</td>
                      <td className={short ? "text-bad font-bold" : ""}>{n(avail, 3)}{short && ` — ${t("shortage", "عجز")}`}</td>
                      <td>{money(comp?.costPrice)}</td>
                      <td className="num font-semibold">{money(r2(need * (Number(comp?.costPrice) || 0)))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
          <div className="text-[13px] text-muted">{t("Estimated BOM cost per finished unit", "التكلفة التقديرية لكل وحدة تامة")}: <b className="text-txt">{money(r2(bomCostPerUnit))}</b>{shortage && row.status === "draft" && <span className="text-bad font-semibold ms-2">{t("Some components are short — receiving stock first may be needed.", "بعض المكونات ناقصة — قد يلزم استلام مخزون أولًا.")}</span>}</div>
        </div>
        {row.status === "draft" && bomLines.some((b: any) => stockById.get(Number(b.componentId))?.trackSerial) && (
          <div className="grid md:grid-cols-2 gap-3 mt-4">
            {bomLines.filter((b: any) => stockById.get(Number(b.componentId))?.trackSerial).map((b: any) => {
              const comp = stockById.get(Number(b.componentId));
              return (
                <Field key={b.componentId} label={`${t("Serial numbers for", "الأرقام التسلسلية لـ")} ${comp?.sku ?? b.componentId} (${n(Number(b.quantity) * planned, 0)})`}>
                  <textarea className="inp" dir="ltr" rows={2} value={serialInputs[Number(b.componentId)] ?? ""} onChange={(e) => setSerialInputs({ ...serialInputs, [Number(b.componentId)]: e.target.value })} placeholder={t("One serial per line", "رقم في كل سطر")} />
                </Field>
              );
            })}
          </div>
        )}
        {canIssue && bomLines.length > 0 && (
          <div className="flex justify-end mt-4">
            <button className="btn btn-primary" disabled={busy} onClick={doIssue}><Icon name="Wrench" size={15} />{t("Issue materials & start production", "صرف الخامات وبدء التصنيع")}</button>
          </div>
        )}
      </div>

      {row.status === "in_progress" && (
        <div className="card card-pad mb-4 anim-up">
          <div className="font-bold mb-3">{t("Receive finished goods", "استلام المنتج التام")}</div>
          <div className="grid sm:grid-cols-[180px_1fr_auto] gap-3 items-end">
            <Field label={t("Quantity received", "الكمية المستلمة")} req>
              <input className="inp" type="number" step="any" min="0" max={remaining} value={receiveQty} onChange={(e) => setReceiveQty(e.target.value)} placeholder={String(remaining)} />
            </Field>
            {finished?.trackSerial ? (
              <Field label={t("Serial numbers (one per unit)", "الأرقام التسلسلية (رقم لكل وحدة)")} req>
                <textarea className="inp" dir="ltr" rows={2} value={finishedSerials} onChange={(e) => setFinishedSerials(e.target.value)} placeholder={t("One serial per line", "رقم في كل سطر")} />
              </Field>
            ) : <div className="text-[13px] text-muted pb-2">{t("Received at unit cost", "يُستلم بتكلفة الوحدة")}: <b className="text-txt">{money(row.unitCost)}</b></div>}
            <button className="btn btn-primary" disabled={busy || !(Number(receiveQty) > 0)} onClick={doReceive}><Icon name="PackagePlus" size={15} />{t("Receive into stock", "استلام في المخزون")}</button>
          </div>
        </div>
      )}

      <div className="card card-pad anim-up">
        <div className="font-bold mb-3">{t("History", "السجل")}</div>
        <History entity="production_orders" id={id} />
      </div>

      <Modal open={confirmCancel} onClose={() => setConfirmCancel(false)} title={t("Cancel production order", "إلغاء أمر التصنيع")}
        footer={<><button className="btn" onClick={() => setConfirmCancel(false)}>{t("Keep order", "إبقاء الأمر")}</button><button className="btn btn-primary" disabled={busy} onClick={doCancel}>{t("Cancel & return materials", "إلغاء وإعادة الخامات")}</button></>}>
        <p className="text-[13.5px] leading-relaxed">{t("The order will be cancelled and any materials already issued will be returned to the warehouse stock.", "سيُلغى الأمر وتُعاد أي خامات مصروفة إلى مخزون المستودع.")}</p>
      </Modal>
    </>
  );
}

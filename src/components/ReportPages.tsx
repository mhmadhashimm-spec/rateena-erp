"use client";
import { useState } from "react";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { Badge, ErrorBox, exportRows, Loading, PageHeader, Stat, useFetch, call, useRun } from "@/components/ui";
import { BarChart } from "@/components/charts";
import type { Col } from "@/lib/reports";

export function ReportViewer({ name, canExport }: { name: string; canExport: boolean }) {
  const { t, l, n, money, lang, dt } = useApp();
  const { run } = useRun();
  const y = new Date().getFullYear();
  const [from, setFrom] = useState(`${y}-01-01`);
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [applied, setApplied] = useState({ from, to });
  const { data, error, loading, reload } = useFetch(`/api/reports/${name}?from=${applied.from}&to=${applied.to}`);
  const fmt = (c: Col, row: any) => {
    const v = c.alt && lang === "ar" && row[c.alt] ? row[c.alt] : row[c.key];
    if (v == null || v === "") return "—";
    switch (c.type) { case "money": return money(v); case "number": return n(v, Number(v) % 1 ? 2 : 0); case "percent": return `${n(v, 1)}%`; case "date": return dt(v); default: return String(v); }
  };
  const doExport = async (kind: "csv" | "xls") => {
    const d = await run(() => call(`/api/reports/${name}?from=${applied.from}&to=${applied.to}&export=1`));
    if (!d) return;
    exportRows(name, kind, d.columns.map((c: Col) => l(c.label)), d.rows.map((r: any) => d.columns.map((c: Col) => (c.alt && lang === "ar" && r[c.alt] ? r[c.alt] : r[c.key]))), lang === "ar");
  };
  if (error) return <ErrorBox msg={error} retry={reload} />;
  const hasRange = data?.dates === "range", hasAsOf = data?.dates === "asof";
  return (
    <>
      <PageHeader title={data ? l(data.title) : "…"} subtitle={data && `${hasRange ? `${data.from} → ${data.to}` : hasAsOf ? `${t("As of", "حتى")} ${data.to}` : ""}`}
        actions={<>{(hasRange || hasAsOf) && <>{hasRange && <input className="inp w-auto" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}<input className="inp w-auto" type="date" value={to} onChange={(e) => setTo(e.target.value)} /><button className="btn btn-dark" onClick={() => setApplied({ from, to })}>{t("Apply", "تطبيق")}</button></>}
          {canExport && <><button className="btn" onClick={() => doExport("xls")}><Icon name="Download" size={15} />Excel</button><button className="btn" onClick={() => doExport("csv")}><Icon name="Download" size={15} />CSV</button></>}<button className="btn" onClick={() => window.print()}><Icon name="Printer" size={15} />PDF</button></>} />
      {loading && !data ? <Loading /> : data && (
        <div className="space-y-4">
          {data.summary && <div className="grid grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-3">{data.summary.map((s: any, i: number) => <Stat key={i} label={l(s.label)} value={s.type === "money" ? money(s.value) : s.type === "percent" ? `${n(s.value, 1)}%` : n(s.value)} />)}</div>}
          {data.chart && data.rows.length > 0 && <div className="card card-pad a4-keep"><BarChart data={data.rows.map((r: any) => ({ ...r, label: (data.columns.find((c: Col) => c.key === data.chart.x)?.alt && lang === "ar" ? r[data.columns.find((c: Col) => c.key === data.chart.x).alt] : r[data.chart.x]) }))} series={data.chart.y.map((k: string) => ({ key: k, label: l(data.columns.find((c: Col) => c.key === k)?.label ?? [k, k]) }))} /></div>}
          <div className="card overflow-x-auto print:overflow-visible anim-up"><table className="tbl w-full"><thead><tr>{data.columns.map((c: Col) => <th key={c.key} className={["money", "number", "percent"].includes(c.type ?? "") ? "num" : ""}>{l(c.label)}</th>)}</tr></thead>
            <tbody>{data.rows.map((r: any, i: number) => <tr key={i}>{data.columns.map((c: Col) => <td key={c.key} className={["money", "number", "percent"].includes(c.type ?? "") ? "num" : ""}>{c.type === "status" ? <Badge v={r[c.key]} /> : fmt(c, r)}</td>)}</tr>)}
              {!data.rows.length && <tr><td colSpan={data.columns.length} className="text-center text-muted py-10">{t("No data for the selected period", "لا توجد بيانات للفترة المحددة")}</td></tr>}</tbody></table></div>
        </div>)}
    </>
  );
}

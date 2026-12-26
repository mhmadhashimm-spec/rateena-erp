"use client";
import { useId, useState } from "react";
import { useApp } from "@/components/i18n";

const PALETTE = ["#43b71c", "#94a3b8", "#ffce29", "#4d8fff", "#9274cf", "#fb6581", "#2f9e8f", "#f5a524"];
const compact = (n: number) => (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + "M" : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(Math.round(n * 10) / 10));

function EmptyChart() {
  const { t } = useApp();
  return (
    <div className="flex flex-col items-center justify-center gap-2 text-muted py-12">
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="opacity-35">
        <path d="M3.5 20.5h17" /><path d="M7 20.5v-6M12 20.5V6M17 20.5v-9" />
      </svg>
      <div className="text-xs font-semibold">{t("No data yet", "لا توجد بيانات بعد")}</div>
    </div>
  );
}

export function Sparkline({ data, color = "#248a18", width = 116, height = 36 }: { data: number[]; color?: string; width?: number; height?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const vals = data.length > 1 ? data : [0, 0];
  const max = Math.max(...vals), min = Math.min(...vals), rng = max - min || 1;
  const step = width / (vals.length - 1);
  const pts = vals.map((v, i) => [i * step, 3 + (1 - (v - min) / rng) * (height - 8)] as const);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  if (max === min) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible shrink-0" aria-hidden>
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke={color} strokeWidth="2" strokeDasharray="1 4" strokeLinecap="round" opacity=".55" />
        <circle cx={width} cy={height / 2} r="2.4" fill={color} opacity=".7" />
      </svg>
    );
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible shrink-0" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity=".26" /><stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill={color} />
    </svg>
  );
}

export function BarChart({ data, series, height = 220, fmt }: { data: Record<string, any>[]; series: { key: string; label: string; color?: string }[]; height?: number; fmt?: (n: number) => string }) {
  const { n } = useApp();
  const [hover, setHover] = useState<number | null>(null);
  const f = fmt ?? ((v: number) => n(v, 0));
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
  const W = Math.max(320, data.length * (series.length * 18 + 22));
  const H = height, pad = { t: 10, b: 36, l: 44, r: 8 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const gw = iw / Math.max(1, data.length);
  const bw = Math.min(26, (gw * 0.7) / series.length);
  if (!data.length) return <EmptyChart />;
  return (
    <div className="relative w-full overflow-x-auto" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ minWidth: Math.min(W, 520), height }}>
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <g key={p}><line x1={pad.l} x2={W - pad.r} y1={pad.t + ih * (1 - p)} y2={pad.t + ih * (1 - p)} stroke="#e8edf3" /><text x={pad.l - 6} y={pad.t + ih * (1 - p) + 4} fontSize="10" textAnchor="end" fill="#94a3b8">{compact(max * p)}</text></g>
        ))}
        {data.map((d, i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <rect x={pad.l + i * gw} y={pad.t} width={gw} height={ih} fill={hover === i ? "#49d81912" : "transparent"} />
            {series.map((s, j) => {
              const v = Number(d[s.key]) || 0; const h = (Math.max(0, v) / max) * ih;
              return <rect key={s.key} className="bar-grow" x={pad.l + i * gw + (gw - bw * series.length) / 2 + j * bw} y={pad.t + ih - h} width={bw - 2} height={h} rx="5" fill={s.color ?? PALETTE[j]} style={{ animationDelay: `${i * 40}ms` }} />;
            })}
            <text x={pad.l + i * gw + gw / 2} y={H - 18} fontSize="10.5" textAnchor="middle" fill="#64748b">{String(d.label ?? d.month ?? "").slice(0, 10)}</text>
          </g>
        ))}
      </svg>
      {hover != null && (
        <div className="absolute top-1 start-12 bg-ink text-white text-xs rounded-lg px-3 py-2 shadow-lg pointer-events-none" dir="auto">
          <div className="font-semibold mb-1">{String(data[hover].label ?? data[hover].month)}</div>
          {series.map((s, j) => <div key={s.key} className="flex items-center gap-2"><i className="w-2 h-2 rounded-full" style={{ background: s.color ?? PALETTE[j] }} />{s.label}: <b>{f(Number(data[hover][s.key]) || 0)}</b></div>)}
        </div>
      )}
      {series.length > 1 && <div className="flex gap-4 justify-center text-xs text-muted mt-1" dir="auto">{series.map((s, j) => <span key={s.key} className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color ?? PALETTE[j] }} />{s.label}</span>)}</div>}
    </div>
  );
}

export function LineChart({ data, series, height = 220, fmt }: { data: Record<string, any>[]; series: { key: string; label: string; color?: string }[]; height?: number; fmt?: (n: number) => string }) {
  const { n } = useApp();
  const [hover, setHover] = useState<number | null>(null);
  const f = fmt ?? ((v: number) => n(v, 0));
  const vals = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0));
  const max = Math.max(1, ...vals), min = Math.min(0, ...vals);
  const W = 560, H = height, pad = { t: 10, b: 30, l: 44, r: 12 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - ((v - min) / (max - min || 1)) * ih;
  if (!data.length) return <EmptyChart />;
  return (
    <div className="relative w-full" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((p) => <g key={p}><line x1={pad.l} x2={W - pad.r} y1={pad.t + ih * (1 - p)} y2={pad.t + ih * (1 - p)} stroke="#e8edf3" /><text x={pad.l - 6} y={pad.t + ih * (1 - p) + 4} fontSize="10" textAnchor="end" fill="#94a3b8">{compact(min + (max - min) * p)}</text></g>)}
        {series.map((s, j) => {
          const d = data.map((r, i) => `${i ? "L" : "M"}${x(i)},${y(Number(r[s.key]) || 0)}`).join(" ");
          const col = s.color ?? PALETTE[j];
          return <g key={s.key}><path d={`${d} L${x(data.length - 1)},${y(min)} L${x(0)},${y(min)} Z`} fill={col} opacity=".08" /><path d={d} fill="none" stroke={col} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />{data.map((r, i) => <circle key={i} cx={x(i)} cy={y(Number(r[s.key]) || 0)} r={hover === i ? 5 : 3} fill="#fff" stroke={col} strokeWidth="2" />)}</g>;
        })}
        {data.map((r, i) => <g key={i}><rect x={x(i) - 20} y={0} width={40} height={H} fill="transparent" onMouseEnter={() => setHover(i)} /><text x={x(i)} y={H - 10} fontSize="10.5" textAnchor="middle" fill="#64748b">{String(r.label ?? r.month ?? "").slice(-5)}</text></g>)}
      </svg>
      {hover != null && <div className="absolute top-1 end-2 bg-ink text-white text-xs rounded-lg px-3 py-2 shadow-lg pointer-events-none" dir="auto"><div className="font-semibold mb-1">{String(data[hover].label ?? data[hover].month)}</div>{series.map((s, j) => <div key={s.key} className="flex items-center gap-2"><i className="w-2 h-2 rounded-full" style={{ background: s.color ?? PALETTE[j] }} />{s.label}: <b>{f(Number(data[hover][s.key]) || 0)}</b></div>)}</div>}
      <div className="flex gap-4 justify-center text-xs text-muted" dir="auto">{series.map((s, j) => <span key={s.key} className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color ?? PALETTE[j] }} />{s.label}</span>)}</div>
    </div>
  );
}

export function Donut({ data, size = 170, fmt }: { data: { label: string; value: number }[]; size?: number; fmt?: (n: number) => string }) {
  const { n, t } = useApp();
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + (Number(d.value) || 0), 0);
  const r = 62, C = 2 * Math.PI * r;
  let off = 0;
  if (!total) return <EmptyChart />;
  return (
    <div className="flex flex-wrap items-center justify-center gap-5" dir="ltr">
      <svg width={size} height={size} viewBox="0 0 160 160">
        <g transform="rotate(-90 80 80)">
          {data.map((d, i) => {
            const len = (d.value / total) * C; const el = <circle key={i} cx="80" cy="80" r={r} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth={hover === i ? 24 : 20} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} style={{ transition: "stroke-width .15s" }} />;
            off += len; return el;
          })}
        </g>
        <text x="80" y="76" textAnchor="middle" fontSize="20" fontWeight="700" className="chart-center-value">{hover != null ? (fmt ?? ((v) => n(v)))(data[hover].value) : (fmt ?? ((v) => n(v)))(total)}</text>
        <text x="80" y="94" textAnchor="middle" fontSize="10" fill="#64748b">{hover != null ? data[hover].label : t("Total", "الإجمالي")}</text>
      </svg>
      <div className="space-y-1.5 text-[12.5px]" dir="auto">{data.map((d, i) => <div key={i} className="flex items-center gap-2"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="text-slate-600">{d.label}</span><b className="ms-auto ps-3 tabular-nums">{(fmt ?? ((v) => n(v)))(d.value)}</b></div>)}</div>
    </div>
  );
}

export function HBars({ data, fmt }: { data: { label: string; value: number }[]; fmt?: (n: number) => string }) {
  const { n } = useApp();
  const max = Math.max(1, ...data.map((d) => d.value));
  return <div className="space-y-2.5">{data.map((d, i) => <div key={i}><div className="flex justify-between text-[12.5px] mb-1"><span className="text-slate-600 truncate">{d.label}</span><b className="tabular-nums">{(fmt ?? ((v) => n(v)))(d.value)}</b></div><div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-sun transition-all duration-700" style={{ width: `${(d.value / max) * 100}%`, background: PALETTE[i % PALETTE.length] }} /></div></div>)}</div>;
}

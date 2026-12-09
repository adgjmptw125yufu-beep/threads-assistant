"use client";

import { useState } from "react";

/**
 * 1系列の折れ線（フォロワー推移など）。凡例は付けず、タイトルで何を表すかを示す。
 * 線 2px・点 r4（白い縁取り）・面は10%の薄い色・横の目盛り線は1px。ホバーで縦線と吹き出し。
 */
export interface LinePoint {
  label: string;
  value: number;
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v));
  return out;
}

export function LineChart({ points, unit = "", height = 200, label }: { points: LinePoint[]; unit?: string; height?: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pad = { l: 48, r: 16, t: 12, b: 26 };
  if (points.length < 2) {
    return <p className="py-8 text-center text-sm text-muted-foreground">データが2日分そろうと、推移を表示します。</p>;
  }
  const values = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1] === yMin ? yMin + 1 : ticks[ticks.length - 1];
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - yMin) / (yMax - yMin)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${path} L${x(points.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`;
  const last = points.length - 1;
  const xLabels = [0, Math.floor(last / 2), last];
  const fmt = (v: number) => `${v.toLocaleString("ja-JP")}${unit}`;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--muted-foreground)">
              {t.toLocaleString("ja-JP")}
            </text>
          </g>
        ))}
        {xLabels.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"} fontSize={11} fill="var(--muted-foreground)">
            {points[i].label}
          </text>
        ))}
        <path d={area} fill="var(--viz-1)" opacity={0.1} />
        <path d={path} fill="none" stroke="var(--viz-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {/* 最新の値だけ直接ラベルを付ける */}
        <circle cx={x(last)} cy={y(points[last].value)} r={4} fill="var(--viz-1)" stroke="white" strokeWidth={2} />
        <text x={x(last) - 6} y={y(points[last].value) - 10} textAnchor="end" fontSize={12} fontWeight={600} fill="var(--foreground)">
          {fmt(points[last].value)}
        </text>
        {hover != null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--muted-foreground)" strokeWidth={1} />
            <circle cx={x(hover)} cy={y(points[hover].value)} r={5} fill="var(--viz-1)" stroke="white" strokeWidth={2} />
          </>
        )}
        {points.map((p, i) => {
          const w = (W - pad.l - pad.r) / (points.length - 1);
          return <rect key={i} x={x(i) - w / 2} y={pad.t} width={w} height={H - pad.t - pad.b} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />;
        })}
      </svg>
      {hover != null && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs shadow-sm"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${hover > last / 2 ? "-105%" : "5%"})` }}
          role="status"
        >
          <p className="text-muted-foreground">{points[hover].label}</p>
          <p className="font-semibold tabular-nums">{fmt(points[hover].value)}</p>
        </div>
      )}
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer">表で見る</summary>
        <table className="mt-2 w-full max-w-xs">
          <tbody>
            {points.map((p) => (
              <tr key={p.label} className="border-b border-border/60">
                <td className="py-1">{p.label}</td>
                <td className="py-1 text-right tabular-nums text-foreground">{fmt(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

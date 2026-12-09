"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * 曜日 × 時間帯のヒートマップ（大きさ＝エンゲージメント率）。1色の濃淡（順序のある量）で表す。
 * 投稿がないマスは灰色の「—」。値はホバーと「表で見る」で確認できる。
 */
const RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac"];

export interface HeatmapCell {
  count: number;
  rate: number | null;
}

export function Heatmap({ rows, cols, cells, label }: { rows: string[]; cols: string[]; cells: HeatmapCell[][]; label: string }) {
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const rates = cells.flat().map((c) => c.rate).filter((r): r is number => r != null);
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  const step = (r: number) => (max === min ? RAMP.length - 1 : Math.min(RAMP.length - 1, Math.floor(((r - min) / (max - min)) * RAMP.length)));
  const pct = (r: number) => `${(r * 100).toFixed(1)}%`;
  const h = hover ? cells[hover.r][hover.c] : null;

  return (
    <div className="space-y-3" aria-label={label}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-separate" style={{ borderSpacing: 2 }}>
          <thead>
            <tr>
              <th />
              {cols.map((c) => (
                <th key={c} className="pb-1 text-[11px] font-normal text-muted-foreground">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={row}>
                <th className="pr-2 text-right text-xs font-normal text-muted-foreground">{row}</th>
                {cols.map((col, c) => {
                  const cell = cells[r][c];
                  const active = hover?.r === r && hover?.c === c;
                  return (
                    <td key={col} className="p-0">
                      <button
                        type="button"
                        aria-label={`${row} ${col}: ${cell.rate == null ? "投稿なし" : `${pct(cell.rate)}（${cell.count}件）`}`}
                        onMouseEnter={() => setHover({ r, c })}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover({ r, c })}
                        onClick={() => setHover({ r, c })}
                        className={cn("block h-8 w-full rounded-[4px] text-[10px] text-muted-foreground", cell.rate == null && "bg-muted", active && "ring-2 ring-foreground/60")}
                        style={cell.rate != null ? { background: RAMP[step(cell.rate)] } : undefined}
                        data-testid={cell.rate != null ? "heat-cell" : undefined}
                      >
                        {cell.rate == null ? "—" : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <span>低い</span>
          {RAMP.map((c) => <span key={c} className="h-3 w-5 rounded-[3px]" style={{ background: c }} />)}
          <span>高い</span>
          {rates.length > 0 && <span className="ml-2 tabular-nums">（{pct(min)}〜{pct(max)}）</span>}
        </div>
        <p role="status" className="min-h-4 text-foreground">
          {hover && h ? `${rows[hover.r]} ${cols[hover.c]}: ${h.rate == null ? "投稿なし（表示回数100以上の投稿のみ）" : `エンゲージメント率 ${pct(h.rate)}・${h.count}件`}` : "マスに触れると数字が出ます"}
        </p>
      </div>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">表で見る</summary>
        <table className="mt-2 text-left">
          <thead>
            <tr><th className="pr-4 font-medium">曜日・時間帯</th><th className="pr-4 font-medium">エンゲージメント率</th><th className="font-medium">投稿数</th></tr>
          </thead>
          <tbody className="text-foreground">
            {rows.flatMap((row, r) =>
              cols.map((col, c) =>
                cells[r][c].rate == null ? null : (
                  <tr key={`${r}-${c}`}><td className="pr-4">{row} {col}</td><td className="pr-4 tabular-nums">{pct(cells[r][c].rate!)}</td><td className="tabular-nums">{cells[r][c].count}</td></tr>
                ),
              ),
            )}
          </tbody>
        </table>
      </details>
    </div>
  );
}

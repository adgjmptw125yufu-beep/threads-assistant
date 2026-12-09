import { cn } from "@/lib/utils";

/** 数字1つを大きく見せるタイル。delta は「前の期間との差」。上がって良いものは緑、下がったら赤 */
export function StatTile({ label, value, delta, deltaLabel, testId }: { label: string; value: string; delta?: number | null; deltaLabel?: string; testId?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-white p-4" data-testid={testId}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {deltaLabel && (
        <p className={cn("mt-0.5 text-xs tabular-nums", delta == null || delta === 0 ? "text-muted-foreground" : delta > 0 ? "text-success" : "text-danger")}>
          {delta != null && delta > 0 ? "▲ " : delta != null && delta < 0 ? "▼ " : ""}
          {deltaLabel}
        </p>
      )}
    </div>
  );
}

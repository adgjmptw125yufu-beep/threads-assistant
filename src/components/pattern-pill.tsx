import { getPattern, POST_PATTERNS, type PatternKey } from "@/lib/patterns";
import { cn } from "@/lib/utils";

/** 投稿パターンを色分けしたピル型ラベル */
export function PatternPill({ pattern, className }: { pattern: PatternKey; className?: string }) {
  const p = getPattern(pattern);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold",
        p.color.bg,
        p.color.text,
        p.color.border,
        className,
      )}
      data-pattern={p.key}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", p.color.dot)} aria-hidden />
      {p.label}
    </span>
  );
}

/** 仕様 6.1 の表をそのまま画面に表示する */
export function PatternTable() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th className="whitespace-nowrap py-2 pr-3 font-medium">投稿パターン</th>
            <th className="whitespace-nowrap py-2 pr-3 font-medium">太くする要素</th>
            <th className="whitespace-nowrap py-2 pr-3 font-medium">使う要素</th>
            <th className="whitespace-nowrap py-2 pr-3 font-medium">薄くする要素</th>
            <th className="whitespace-nowrap py-2 pr-3 font-medium">いちばん大事にすること</th>
            <th className="whitespace-nowrap py-2 font-medium">合うCTA（強さ）</th>
          </tr>
        </thead>
        <tbody>
          {POST_PATTERNS.map((p) => (
            <tr key={p.key} className="border-b border-border/60 last:border-0">
              <td className="py-2.5 pr-3">
                <PatternPill pattern={p.key} />
              </td>
              <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-coral-strong">{p.thick.join("・")}</td>
              <td className="whitespace-nowrap py-2.5 pr-3">{p.use.join("・")}</td>
              <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">{p.thin.length ? p.thin.join("・") : "なし"}</td>
              <td className="py-2.5 pr-3">{p.principle}</td>
              <td className="py-2.5">{p.cta.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 1週間分のプランの「案件への直接誘導」の投稿につけるラベル */
export function OfferPill({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-foreground/60 bg-foreground px-3 py-1 text-xs font-semibold text-background", className)}
      data-offer
    >
      案件への誘導
    </span>
  );
}

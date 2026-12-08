import { getPattern, PATTERN_KEYS, type PatternKey } from "@/lib/patterns";

/** 1週間の予約がパターンに偏っていないかを見る（偏りすぎると反応の比較ができないため） */
export function weekBalanceWarnings(patterns: PatternKey[]): string[] {
  const total = patterns.length;
  if (total < 3) return [];
  const counts = new Map<PatternKey, number>();
  for (const p of patterns) counts.set(p, (counts.get(p) ?? 0) + 1);
  const out: string[] = [];
  for (const [p, n] of counts) {
    if (n / total >= 0.6) out.push(`今週は「${getPattern(p).label}」が${n}/${total}件と多めです。ほかのパターンも混ぜると、どれが効くか比べやすくなります。`);
  }
  if (total >= 5) {
    const missing = PATTERN_KEYS.filter((k) => !counts.has(k)).map((k) => getPattern(k).label);
    if (missing.length) out.push(`今週まだ使っていないパターン: ${missing.join("・")}`);
  }
  return out;
}

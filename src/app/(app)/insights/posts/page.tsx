import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { loadInsightsView, parsePeriod } from "@/lib/insights/view";
import { fmtNum, fmtRate, inRange } from "@/lib/insights/analytics";
import { engagementRate, hasEnoughViews, replyRate, spreadRate } from "@/lib/metrics";
import { firstLine } from "@/lib/checks/text";
import { formatTz } from "@/lib/time";
import { POST_PATTERNS, PATTERN_KEYS, type PatternKey } from "@/lib/patterns";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { InsightsEmpty } from "@/components/app/insights-empty";
import { setPatternAction } from "@/server/insights-actions";
import { AlertTriangle } from "lucide-react";

const SORTS = { date: "新しい順", views: "表示回数", er: "エンゲージメント率", reply: "返信率", spread: "拡散率" } as const;
type SortKey = keyof typeof SORTS;
const SOURCE: Record<string, string> = { ai: "AIが分類", rule: "自動で分類（ルール）", user: "手で設定", schedule: "予約から" };

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ period?: string; sort?: string; pattern?: string; enough?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const days = parsePeriod(sp.period);
  const sort: SortKey = sp.sort && sp.sort in SORTS ? (sp.sort as SortKey) : "date";
  const pf = sp.pattern === "none" ? "none" : (PATTERN_KEYS as string[]).includes(sp.pattern ?? "") ? (sp.pattern as PatternKey) : "";
  const onlyEnough = sp.enough === "1";
  const { posts, start, end } = await loadInsightsView(user.id, user.timezone, days);
  let list = inRange(posts, start, end).map((p) => ({
    ...p,
    er: p.m ? engagementRate(p.m) : null,
    rr: p.m ? replyRate(p.m) : null,
    sr: p.m ? spreadRate(p.m) : null,
    enough: !!p.m && hasEnoughViews(p.m),
  }));
  if (!list.length) return <InsightsEmpty />;
  if (pf === "none") list = list.filter((p) => !p.pattern);
  else if (pf) list = list.filter((p) => p.pattern === pf);
  if (onlyEnough) list = list.filter((p) => p.enough);
  const val = (p: (typeof list)[number]) =>
    sort === "views" ? (p.m?.views ?? -1) : sort === "er" ? (p.enough ? p.er ?? -1 : -1) : sort === "reply" ? (p.enough ? p.rr ?? -1 : -1) : sort === "spread" ? (p.enough ? p.sr ?? -1 : -1) : p.postedAt.getTime();
  list.sort((a, b) => val(b) - val(a));
  const back = `/insights/posts?period=${days}&sort=${sort}&pattern=${pf}${onlyEnough ? "&enough=1" : ""}`;

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-white p-4" method="get">
        <input type="hidden" name="period" value={days} />
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground">並び替え</span>
          <Select name="sort" defaultValue={sort} className="h-9 w-40">
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground">パターン</span>
          <Select name="pattern" defaultValue={pf} className="h-9 w-40">
            <option value="">すべて</option>
            {POST_PATTERNS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            <option value="none">未分類</option>
          </Select>
        </label>
        <label className="flex h-9 items-center gap-2 text-xs">
          <input type="checkbox" name="enough" value="1" defaultChecked={onlyEnough} className="accent-[var(--coral)]" />
          表示回数100以上だけ
        </label>
        <Button type="submit" size="sm" variant="secondary">絞り込む</Button>
        <span className="ml-auto text-xs text-muted-foreground">{list.length}件</span>
      </form>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-left text-sm" data-testid="posts-table">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-2 font-medium">投稿日時</th>
                <th className="py-2 pr-3 font-medium">1行目</th>
                <th className="py-2 pr-3 text-right font-medium">表示</th>
                <th className="py-2 pr-3 text-right font-medium">いいね</th>
                <th className="py-2 pr-3 text-right font-medium">返信</th>
                <th className="py-2 pr-3 text-right font-medium">エンゲージメント率</th>
                <th className="py-2 pr-3 text-right font-medium">返信率</th>
                <th className="py-2 pr-3 text-right font-medium">拡散率</th>
                <th className="py-2 pr-4 font-medium">パターン</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="border-b border-border/60 align-top last:border-0" data-post-row={p.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs tabular-nums text-muted-foreground">{formatTz(p.postedAt, user.timezone, "M/d（EEE）HH:mm")}</td>
                  <td className="max-w-xs py-2.5 pr-3">
                    {p.permalink ? (
                      <Link href={p.permalink} target="_blank" rel="noreferrer" className="line-clamp-2 hover:underline">{firstLine(p.text) || "（本文なし）"}</Link>
                    ) : (
                      <span className="line-clamp-2">{firstLine(p.text) || "（本文なし）"}</span>
                    )}
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <Link href={`/insights/posts/${p.id}`} className="text-[11px] text-coral hover:underline" data-testid="open-post">詳細・返信</Link>
                      {p.fromResearch && <Badge variant="sky">競合分析から</Badge>}
                      {p.fromReport && <Badge variant="sky">改善レポートから</Badge>}
                    </span>
                    {p.m && !p.enough && (
                      <span className="mt-0.5 flex items-center gap-1 text-[11px] text-warning"><AlertTriangle className="h-3 w-3" />表示回数が少ないため、率の比較から外しています</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{fmtNum(p.m?.views)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{fmtNum(p.m?.likes)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{fmtNum(p.m?.replies)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{p.enough ? fmtRate(p.er) : "—"}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{p.enough ? fmtRate(p.rr, 2) : "—"}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{p.enough ? fmtRate(p.sr, 2) : "—"}</td>
                  <td className="py-2.5 pr-4">
                    <form action={setPatternAction} className="flex items-center gap-1.5">
                      <input type="hidden" name="postId" value={p.id} />
                      <input type="hidden" name="back" value={back} />
                      <Select name="pattern" defaultValue={p.pattern ?? ""} className="h-8 w-36 text-xs" aria-label="パターン">
                        <option value="">未分類</option>
                        {POST_PATTERNS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                      </Select>
                      <Button type="submit" size="sm" variant="ghost">保存</Button>
                    </form>
                    {p.patternSource && (
                      <Badge variant="muted" className="mt-1" title={p.patternReason ?? undefined}>{SOURCE[p.patternSource] ?? p.patternSource}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

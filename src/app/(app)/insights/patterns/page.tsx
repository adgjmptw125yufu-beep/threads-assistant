import { requireUser } from "@/lib/auth/session";
import { loadInsightsView, parsePeriod } from "@/lib/insights/view";
import { fmtNum, fmtRate, GOAL_LABEL, inRange, patternBreakdown, type GoalCheck } from "@/lib/insights/analytics";
import { getPattern } from "@/lib/patterns";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PatternPill } from "@/components/pattern-pill";
import { InsightsEmpty } from "@/components/app/insights-empty";
import { CheckCircle2, HelpCircle, TrendingDown } from "lucide-react";

function GoalBadge({ g }: { g: GoalCheck }) {
  const val = g.metric === "views" || g.metric === "followerGrowth" ? fmtNum(g.value) : fmtRate(g.value, 2);
  const all = g.metric === "views" || g.metric === "followerGrowth" ? fmtNum(g.overall) : fmtRate(g.overall, 2);
  const Icon = g.verdict === "good" ? CheckCircle2 : g.verdict === "weak" ? TrendingDown : HelpCircle;
  const text = g.verdict === "good" ? "目的どおり" : g.verdict === "weak" ? "伸びしろあり" : "データ不足";
  const color = g.verdict === "good" ? "text-success" : g.verdict === "weak" ? "text-warning" : "text-muted-foreground";
  return (
    <div className="text-xs" data-goal={g.metric} data-verdict={g.verdict}>
      <span className={`inline-flex items-center gap-1 font-semibold ${color}`}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {text}
      </span>
      <span className="ml-1 text-muted-foreground">
        {GOAL_LABEL[g.metric]} {val}（全体 {all}）
      </span>
    </div>
  );
}

export default async function PatternsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireUser();
  const days = parsePeriod((await searchParams).period);
  const { posts, daily, start, end } = await loadInsightsView(user.id, user.timezone, days);
  const current = inRange(posts, start, end);
  if (!current.length) return <InsightsEmpty />;
  const rows = patternBreakdown(current, daily, user.timezone);
  const unclassified = current.filter((p) => !p.pattern).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>パターン別の成果</CardTitle>
        <CardDescription>
          パターンごとに見る指標が違います。問いかけ型・共感型は返信率、有益ノウハウ型は拡散率、フック重視型・体験談型は表示回数とフォロワー増。
          それぞれ、この期間の全投稿の値と比べています。
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm" data-testid="pattern-table">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">パターン</th>
              <th className="py-2 pr-3 text-right font-medium">投稿数</th>
              <th className="py-2 pr-3 text-right font-medium">平均表示回数</th>
              <th className="py-2 pr-3 text-right font-medium">エンゲージメント率</th>
              <th className="py-2 pr-3 text-right font-medium">返信率</th>
              <th className="py-2 pr-3 text-right font-medium">拡散率</th>
              <th className="py-2 pr-3 text-right font-medium">投稿日のフォロワー増</th>
              <th className="py-2 font-medium">目的の指標</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.pattern} className="border-b border-border/60 align-top last:border-0" data-pattern-row={r.pattern}>
                <td className="py-3 pr-3">
                  <PatternPill pattern={r.pattern} />
                  <p className="mt-1 text-[11px] text-muted-foreground">{getPattern(r.pattern).principle}</p>
                </td>
                <td className="py-3 pr-3 text-right tabular-nums">{r.posts}</td>
                <td className="py-3 pr-3 text-right tabular-nums">{fmtNum(r.avgViews)}</td>
                <td className="py-3 pr-3 text-right tabular-nums">{fmtRate(r.engagementRate)}</td>
                <td className="py-3 pr-3 text-right tabular-nums">{fmtRate(r.replyRate, 2)}</td>
                <td className="py-3 pr-3 text-right tabular-nums">{fmtRate(r.spreadRate, 2)}</td>
                <td className="py-3 pr-3 text-right tabular-nums">{r.followerDelta == null ? "—" : `${r.followerDelta >= 0 ? "+" : ""}${r.followerDelta.toFixed(1)}人`}</td>
                <td className="space-y-1 py-3">{r.goals.map((g) => <GoalBadge key={g.metric} g={g} />)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted-foreground">
          率を出せた投稿（表示回数100以上）が3件未満のパターンは「データ不足」です。
          {unclassified > 0 && ` 未分類の投稿が${unclassified}件あります（投稿一覧で直せます）。`}
        </p>
      </CardContent>
    </Card>
  );
}

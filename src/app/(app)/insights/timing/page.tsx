import { requireUser } from "@/lib/auth/session";
import { loadInsightsView, parsePeriod } from "@/lib/insights/view";
import { bestSlots, HOUR_BUCKETS, inRange, slotLabel, timingHeatmap, WEEKDAYS_JA, fmtRate } from "@/lib/insights/analytics";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Heatmap } from "@/components/charts/heatmap";
import { InsightsEmpty } from "@/components/app/insights-empty";

export default async function TimingPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireUser();
  const days = parsePeriod((await searchParams).period);
  const { posts, start, end } = await loadInsightsView(user.id, user.timezone, days);
  const current = inRange(posts, start, end);
  if (!current.length) return <InsightsEmpty />;
  const heat = timingHeatmap(current, user.timezone);
  const best = bestSlots(heat);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>曜日 × 時間帯のエンゲージメント率</CardTitle>
          <CardDescription>色が濃いほど反応が良い時間帯です（{user.timezone}）。投稿が少ないうちは、たまたまの差も出ます。</CardDescription>
        </CardHeader>
        <CardContent>
          <Heatmap
            rows={WEEKDAYS_JA}
            cols={HOUR_BUCKETS.map((h) => `${h}時`)}
            cells={heat.map((r) => r.map((c) => ({ count: c.count, rate: c.rate })))}
            label="曜日と時間帯ごとのエンゲージメント率"
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>反応の良い時間帯</CardTitle>
          <CardDescription>投稿が2件以上ある時間帯から選んでいます。予約のおすすめ時刻にも使われます。</CardDescription>
        </CardHeader>
        <CardContent>
          {best.length ? (
            <ol className="space-y-1.5 text-sm" data-testid="best-slots">
              {best.map((c, i) => (
                <li key={`${c.weekday}-${c.bucket}`} className="flex items-center gap-3">
                  <span className="w-5 text-muted-foreground">{i + 1}.</span>
                  <span className="w-32 font-medium">{slotLabel(c)}</span>
                  <span className="tabular-nums">{fmtRate(c.rate)}</span>
                  <span className="text-xs text-muted-foreground">{c.count}件</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">同じ時間帯の投稿が2件以上になると表示します。期間を90日にすると見つかりやすくなります。</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

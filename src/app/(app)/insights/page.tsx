import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { requireUser } from "@/lib/auth/session";
import { loadInsightsView, parsePeriod } from "@/lib/insights/view";
import { fmtNum, fmtRate, hookAnalysis, inRange, periodOverview } from "@/lib/insights/analytics";
import { firstLine } from "@/lib/checks/text";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatTile } from "@/components/app/stat-tile";
import { LineChart } from "@/components/charts/line-chart";
import { PatternPill } from "@/components/pattern-pill";
import { InsightsEmpty } from "@/components/app/insights-empty";

const pctChange = (v: number | null) => (v == null ? "前の期間のデータなし" : `前の期間より ${v >= 0 ? "+" : ""}${Math.round(v * 100)}%`);
const ptChange = (v: number | null) => (v == null ? "前の期間のデータなし" : `前の期間より ${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}pt`);

export default async function InsightsOverview({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireUser();
  const days = parsePeriod((await searchParams).period);
  const tz = user.timezone;
  const { posts, daily, start, end } = await loadInsightsView(user.id, tz, days);
  const ov = periodOverview(posts, daily, start, end, tz);
  const current = inRange(posts, start, end);
  const s = formatInTimeZone(start, tz, "yyyy-MM-dd");
  const points = daily
    .filter((d) => d.followersCount != null && formatInTimeZone(d.date, "UTC", "yyyy-MM-dd") >= s)
    .map((d) => ({ label: formatInTimeZone(d.date, "UTC", "M/d"), value: d.followersCount! }));
  const top = hookAnalysis(current, 3).top;
  const c = ov.current;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="投稿数" value={fmtNum(c.posts)} delta={ov.change.posts} deltaLabel={pctChange(ov.change.posts)} testId="stat-posts" />
        <StatTile label="平均表示回数" value={fmtNum(c.avgViews)} delta={ov.change.avgViews} deltaLabel={pctChange(ov.change.avgViews)} />
        <StatTile label="エンゲージメント率" value={fmtRate(c.engagementRate)} delta={ov.change.engagementRate} deltaLabel={ptChange(ov.change.engagementRate)} testId="stat-er" />
        <StatTile label="返信率" value={fmtRate(c.replyRate, 2)} delta={ov.change.replyRate} deltaLabel={ptChange(ov.change.replyRate)} />
        <StatTile label="拡散率" value={fmtRate(c.spreadRate, 2)} />
        <StatTile
          label="フォロワー増加数"
          value={c.followerGrowth == null ? "—" : `${c.followerGrowth >= 0 ? "+" : ""}${fmtNum(c.followerGrowth)}`}
          delta={ov.change.followerGrowth}
          deltaLabel={ov.change.followerGrowth == null ? "数日分たまると比べられます" : `前の期間より ${ov.change.followerGrowth >= 0 ? "+" : ""}${ov.change.followerGrowth}人`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>フォロワー数の推移</CardTitle>
          <CardDescription>毎日1回、その時点のフォロワー数を保存しています（Threadsの公式APIは過去の推移を返さないため）</CardDescription>
        </CardHeader>
        <CardContent>
          <LineChart points={points} unit="人" label="フォロワー数の推移" />
        </CardContent>
      </Card>

      {current.length === 0 ? (
        <InsightsEmpty />
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>よく反応された投稿</CardTitle>
              <Link href={`/insights/posts?period=${days}&sort=er`} className="text-sm text-coral hover:underline">すべて見る</Link>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {top.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  {p.pattern ? <PatternPill pattern={p.pattern} /> : <span className="text-xs text-muted-foreground">未分類</span>}
                  <span className="min-w-0 flex-1 truncate">{firstLine(p.text)}</span>
                  <span className="tabular-nums text-muted-foreground">{fmtNum(p.m!.views)}回</span>
                  <span className="w-14 text-right font-semibold tabular-nums">{fmtRate(p.rate)}</span>
                </li>
              ))}
              {!top.length && <li className="py-2 text-sm text-muted-foreground">表示回数100以上の投稿がまだありません</li>}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

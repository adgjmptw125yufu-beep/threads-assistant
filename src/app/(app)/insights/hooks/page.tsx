import { requireUser } from "@/lib/auth/session";
import { loadInsightsView, parsePeriod } from "@/lib/insights/view";
import { fmtNum, fmtRate, hookAnalysis, inRange, type HookGroupStats } from "@/lib/insights/analytics";
import { firstLine } from "@/lib/checks/text";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PatternPill } from "@/components/pattern-pill";
import { InsightsEmpty } from "@/components/app/insights-empty";

const share = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);

function Compare({ top, bottom }: { top: HookGroupStats; bottom: HookGroupStats }) {
  const rows: [string, string, string][] = [
    ["1行目の文字数（平均）", top.avgLength == null ? "—" : `${top.avgLength.toFixed(1)}字`, bottom.avgLength == null ? "—" : `${bottom.avgLength.toFixed(1)}字`],
    ["問いかけになっている", share(top.question), share(bottom.question)],
    ["数字が入っている", share(top.number), share(bottom.number)],
    ["具体的な場面がある", share(top.scene), share(bottom.scene)],
  ];
  return (
    <table className="w-full max-w-lg text-sm" data-testid="hook-compare">
      <thead>
        <tr className="border-b border-border text-xs text-muted-foreground">
          <th className="py-2 text-left font-medium">1行目の特徴</th>
          <th className="py-2 text-right font-medium">上位 {top.count}件</th>
          <th className="py-2 text-right font-medium">下位 {bottom.count}件</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, a, b]) => (
          <tr key={k} className="border-b border-border/60 last:border-0">
            <td className="py-2">{k}</td>
            <td className="py-2 text-right font-semibold tabular-nums">{a}</td>
            <td className="py-2 text-right tabular-nums">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function HooksPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireUser();
  const days = parsePeriod((await searchParams).period);
  const { posts, start, end } = await loadInsightsView(user.id, user.timezone, days);
  const current = inRange(posts, start, end);
  if (!current.length) return <InsightsEmpty />;
  const h = hookAnalysis(current, 5);

  const List = ({ title, items }: { title: string; items: typeof h.top }) => (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {items.map((p) => (
            <li key={p.id} className="space-y-1 border-b border-border/60 pb-3 last:border-0">
              <p className="font-medium">{firstLine(p.text)}</p>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                {p.pattern && <PatternPill pattern={p.pattern} className="px-2 py-0.5 text-[11px]" />}
                <span className="tabular-nums">エンゲージメント率 {fmtRate(p.rate)}・表示 {fmtNum(p.m!.views)}回</span>
                <Badge variant="muted">{p.features.length}字</Badge>
                {p.features.question && <Badge variant="sky">問いかけ</Badge>}
                {p.features.number && <Badge variant="sky">数字</Badge>}
                {p.features.scene && <Badge variant="sky">場面</Badge>}
              </div>
            </li>
          ))}
          {!items.length && <li className="text-sm text-muted-foreground">表示回数100以上の投稿が2件以上になると比べられます</li>}
        </ul>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>反応の良いフックと、そうでないフックの違い</CardTitle>
          <CardDescription>エンゲージメント率の上位と下位の投稿の1行目を比べています</CardDescription>
        </CardHeader>
        <CardContent>
          <Compare top={h.topStats} bottom={h.bottomStats} />
        </CardContent>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <List title="上位の1行目" items={h.top} />
        <List title="下位の1行目" items={h.bottom} />
      </div>
    </div>
  );
}

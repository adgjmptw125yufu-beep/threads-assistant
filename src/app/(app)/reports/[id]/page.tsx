import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatTz } from "@/lib/time";
import type { ReportContent } from "@/lib/insights/report";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PatternPill } from "@/components/pattern-pill";
import { PenSquare, ThumbsDown, ThumbsUp } from "lucide-react";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const r = await prisma.improvementReport.findFirst({ where: { id, userId: user.id } });
  if (!r) notFound();
  const c = r.content as unknown as ReportContent;
  const input = r.metricsInput as { sample?: { posts: number; rated_posts: number; tentative: boolean } };
  const tz = user.timezone;

  const Evidence = ({ items, good }: { items: ReportContent["wins"]; good: boolean }) => (
    <ul className="space-y-3">
      {items.map((w, i) => {
        const p = c.posts?.[w.post_id];
        const Icon = good ? ThumbsUp : ThumbsDown;
        return (
          <li key={i} className="flex gap-2.5 text-sm">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${good ? "text-success" : "text-warning"}`} aria-hidden />
            <div className="space-y-1">
              <p className="font-medium">{w.point}</p>
              <p className="text-xs text-muted-foreground">
                根拠: {w.evidence}
              </p>
              {p && (
                <p className="text-xs text-muted-foreground">
                  対象の投稿: 「{p.hook}」（記録上の表示 {p.views}回）
                </p>
              )}
            </div>
          </li>
        );
      })}
      {!items.length && <li className="text-sm text-muted-foreground">なし</li>}
    </ul>
  );

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href="/reports" className="text-sm text-coral hover:underline">← レポートの一覧</Link>
        <h1 className="text-xl font-bold">
          改善レポート（{formatTz(r.periodStart, tz, "M/d")}〜{formatTz(new Date(r.periodEnd.getTime() - 1), tz, "M/d")}）
        </h1>
        <p className="text-xs text-muted-foreground">
          {r.trigger === "weekly" ? "週次の自動レポート" : "手動で作成"} ・ 対象 {input.sample?.posts ?? "—"}件（率の計算に使えたのは {input.sample?.rated_posts ?? "—"}件）
        </p>
      </div>

      {input.sample?.tentative && (
        <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-warning">投稿数が少ないため、改善案はすべて「仮説」です。来週以降のデータで確かめましょう。</p>
      )}

      <Card>
        <CardHeader><CardTitle>今期のまとめ</CardTitle></CardHeader>
        <CardContent><p className="whitespace-pre-wrap text-sm leading-relaxed" data-testid="report-summary">{c.summary}</p></CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>うまくいったこと</CardTitle></CardHeader>
          <CardContent><Evidence items={c.wins} good /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>うまくいかなかったこと</CardTitle></CardHeader>
          <CardContent><Evidence items={c.losses} good={false} /></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>改善案</CardTitle>
          <CardDescription>「この案で投稿を作る」を押すと、改善案を引き継いで5パターンの投稿案を作れます</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4" data-testid="improvements">
            {c.improvements.map((imp, i) => (
              <li key={i} className="rounded-2xl border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{i + 1}. {imp.what}</span>
                  <Badge variant={imp.confidence === "根拠あり" ? "success" : "warning"}>{imp.confidence}</Badge>
                </div>
                <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">なぜ</dt><dd>{imp.why}</dd>
                  <dt className="text-muted-foreground">どう試すか</dt><dd>{imp.how}</dd>
                  <dt className="text-muted-foreground">確かめる指標</dt><dd>{imp.metric}</dd>
                  <dt className="text-muted-foreground">根拠の数字</dt><dd className="tabular-nums" data-testid="improvement-evidence">{imp.evidence}</dd>
                </dl>
                <Button asChild size="sm" className="mt-3">
                  <Link href={`/drafts/new?reportId=${r.id}&focus=${i}`} data-testid={`use-improvement-${i}`}>
                    <PenSquare className="h-4 w-4" />この案で投稿を作る
                  </Link>
                </Button>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {c.borrow_gap_review.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>競合分析の「借りる型」「空いているところ」</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {c.borrow_gap_review.map((b, i) => (
                <li key={i} className="flex flex-wrap items-start gap-2">
                  <Badge variant="sky">{b.kind}</Badge>
                  <Badge variant={b.status === "試行済み" ? "success" : "muted"}>{b.status}</Badge>
                  <span className="font-medium">{b.item}</span>
                  <span className="w-full text-muted-foreground sm:w-auto">— {b.result}</span>
                </li>
              ))}
            </ul>
            {c.handoff_results && <HandoffResults r={c.handoff_results} />}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>来週の投稿計画</CardTitle>
          <CardDescription>パターンの配分と時間帯の案です</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm" data-testid="next-week-plan">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">パターン</th>
                <th className="py-2 pr-3 text-right font-medium">回数</th>
                <th className="py-2 pr-3 font-medium">時間帯</th>
                <th className="py-2 pr-3 font-medium">テーマの例</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {c.next_week_plan.map((n, i) => (
                <tr key={i} className="border-b border-border/60 last:border-0">
                  <td className="py-2.5 pr-3"><PatternPill pattern={n.pattern} /></td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{n.count}回</td>
                  <td className="py-2.5 pr-3">{n.suggested_slots.join("、")}</td>
                  <td className="py-2.5 pr-3">{n.theme_hint}</td>
                  <td className="py-2.5 text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/drafts/new?reportId=${r.id}&plan=${i}`}>このテーマで作る</Link>
                    </Button>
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

type HR = NonNullable<ReportContent["handoff_results"]>;
/** ループの成果: 引き継ぎから作った投稿と、それ以外の投稿の比較（数字はアプリが計算） */
function HandoffResults({ r }: { r: HR }) {
  const rows: [string, HR["others"]][] = [
    ["競合分析の「借りる型」で作った投稿", r.from_research],
    ["改善レポートから作った投稿", r.from_report],
    ["それ以外の投稿", r.others],
  ];
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-sm" data-testid="handoff-results">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th className="py-2 pr-3 font-medium">この期間の投稿</th>
            <th className="py-2 pr-3 text-right font-medium">件数</th>
            <th className="py-2 pr-3 text-right font-medium">平均表示回数</th>
            <th className="py-2 text-right font-medium">エンゲージメント率</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, a]) => (
            <tr key={label} className="border-b border-border/60 last:border-0">
              <td className="py-2 pr-3">{label}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{a.posts}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{a.avgViews == null ? "—" : Math.round(a.avgViews).toLocaleString()}</td>
              <td className="py-2 text-right tabular-nums">{a.engagementRate == null ? "—" : `${(a.engagementRate * 100).toFixed(1)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-muted-foreground">率は表示回数100以上の投稿だけで計算しています。件数が少ないうちは、差があっても偶然のことがあります。</p>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getPattern } from "@/lib/patterns";
import type { ReportContent } from "@/lib/insights/report";
import { getHandoffContext } from "@/lib/drafts/service";
import { aiUsageToday } from "@/lib/ai/usage";
import { aiProvider } from "@/lib/ai/provider";
import { ConceptNote } from "@/components/app/concept-note";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DraftGenerateForm } from "@/components/app/draft-generate-form";
import { PatternTable } from "@/components/pattern-pill";

export const maxDuration = 120;

export default async function NewDraftPage({ searchParams }: { searchParams: Promise<{ reportId?: string; focus?: string; plan?: string; researchId?: string; theme?: string }> }) {
  const user = await requireUser();
  if (!user.concept) redirect("/onboarding/concept");
  const sp = await searchParams;
  // 改善レポートの「この案で投稿を作る」「このテーマで作る」から来たとき
  const report = sp.reportId ? await prisma.improvementReport.findFirst({ where: { id: sp.reportId, userId: user.id } }) : null;
  const content = report?.content as unknown as ReportContent | undefined;
  const imp = content && sp.focus != null ? content.improvements[Number(sp.focus)] : undefined;
  const plan = content && sp.plan != null ? content.next_week_plan[Number(sp.plan)] : undefined;
  const focus = imp
    ? `${imp.what}（どう試すか: ${imp.how}／確かめる指標: ${imp.metric}）`
    : plan
      ? `来週の計画: ${getPattern(plan.pattern).label}を${plan.count}回（${plan.suggested_slots.join("、")}）`
      : null;
  const [handoff, usage] = await Promise.all([getHandoffContext(user.id, { ...(report ? { reportId: report.id } : {}), ...(sp.researchId ? { researchId: sp.researchId } : {}) }), aiUsageToday(user.id)]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">投稿案を作る</h1>
          <p className="text-sm text-muted-foreground">1つのテーマから、5つのパターンの投稿案をまとめて作ります。</p>
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href="/drafts/week/new" className="text-coral hover:underline">1週間分をまとめて作る →</Link>
          <Link href="/drafts" className="text-coral hover:underline">作った投稿案の一覧</Link>
        </div>
      </div>

      <ConceptNote concept={user.concept} />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardContent className="p-5">
            {focus && (
              <div className="mb-4 rounded-xl border border-coral/40 bg-coral-soft px-4 py-3 text-sm" data-testid="report-focus">
                <p className="text-xs font-semibold text-coral-strong">改善レポートから引き継ぎ</p>
                <p>{focus}</p>
              </div>
            )}
            <DraftGenerateForm
              defaultOffer={user.concept.offer}
              researchId={handoff.researchId}
              reportId={report?.id ?? null}
              defaultTheme={plan?.theme_hint ?? (sp.theme ? sp.theme.slice(0, 100) : undefined)}
              focus={focus}
            />
            <p className="mt-3 text-xs text-muted-foreground">
              {aiProvider() === "manual"
                ? "AIへの依頼は、依頼文をコピーして claude.ai に貼る方式です（APIを使わないので費用はかかりません）"
                : `今日のAI利用: ${usage.used} / ${usage.limit} 回`}
            </p>
          </CardContent>
        </Card>

        <Card className="h-fit" data-testid="handoff">
          <CardHeader>
            <CardTitle>AIに渡す引き継ぎ</CardTitle>
            <CardDescription>競合分析と改善レポートの結果を、投稿案づくりに使います</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">競合分析で決めた「借りる型」</p>
              {handoff.borrow ? (
                <p data-testid="handoff-borrow">{handoff.borrow}</p>
              ) : (
                <p>
                  まだありません（<Link href="/research" className="text-coral hover:underline">競合分析</Link>で横断比較を確定すると入ります）
                </p>
              )}
            </div>
            {handoff.gaps.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground">差別化のすき間</p>
                <ul className="list-disc pl-4">{handoff.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
              </div>
            )}
            <div>
              <p className="text-xs font-semibold text-muted-foreground">最新の改善レポート</p>
              {handoff.improvements.length ? (
                <ul className="list-disc pl-4">{handoff.improvements.map((i) => <li key={i}>{i}</li>)}</ul>
              ) : (
                <p>まだありません（<Link href="/reports" className="text-coral hover:underline">改善レポート</Link>で作れます）</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>5つの投稿パターン</CardTitle>
          <CardDescription>パターンごとに「太くする要素」とCTAの強さが決まっています</CardDescription>
        </CardHeader>
        <CardContent>
          <PatternTable />
        </CardContent>
      </Card>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getHandoffContext } from "@/lib/drafts/service";
import { aiUsageToday } from "@/lib/ai/usage";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DraftGenerateForm } from "@/components/app/draft-generate-form";
import { PatternTable } from "@/components/pattern-pill";

export const maxDuration = 120;

export default async function NewDraftPage() {
  const user = await requireUser();
  if (!user.concept) redirect("/onboarding/concept");
  const [handoff, usage] = await Promise.all([getHandoffContext(user.id), aiUsageToday(user.id)]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">投稿案を作る</h1>
          <p className="text-sm text-muted-foreground">1つのテーマから、5つのパターンの投稿案をまとめて作ります。</p>
        </div>
        <Link href="/drafts" className="text-sm text-coral hover:underline">作った投稿案の一覧</Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardContent className="p-5">
            <DraftGenerateForm defaultOffer={user.concept.offer} researchId={handoff.researchId} reportId={handoff.reportId} />
            <p className="mt-3 text-xs text-muted-foreground">
              今日のAI利用: {usage.used} / {usage.limit} 回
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
              <p>{handoff.borrow ?? "まだありません（競合分析はM4で追加）"}</p>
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
                <p>まだありません（改善レポートはM6で追加）</p>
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

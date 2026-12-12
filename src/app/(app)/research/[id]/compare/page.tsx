import { aiCostNote } from "@/lib/ai/cost-note";
import Link from "next/link";
import { Lock, PenSquare, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { comparisonOf, evidencePostsOf, progressOf } from "@/lib/research/service";
import { loadResearchOr404 } from "@/lib/research/load";
import { COMPARISON_SECTIONS, evidenceLabel, type ComparisonContent } from "@/lib/research/core";
import { formatTz } from "@/lib/time";
import { aiUsageToday } from "@/lib/ai/usage";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ComparisonEditor } from "@/components/app/comparison-editor";
import { ExportButtons, Flash, ResearchSteps } from "@/components/app/research-ui";
import { compareComparisonAction, draftComparisonAction } from "@/server/research-actions";

export const maxDuration = 120;

const EMPTY: ComparisonContent = { common: [], differences: [], borrow: { pattern: "", reason: "", evidence: [] }, gaps: [] };

function AiView({ c }: { c: ComparisonContent }) {
  return (
    <div className="space-y-3 text-xs">
      {COMPARISON_SECTIONS.map((s) => (
        <div key={s.key}>
          <p className="font-semibold">{s.label}</p>
          {s.key === "borrow" ? (
            <p>
              {c.borrow.pattern}（{c.borrow.reason}）
            </p>
          ) : (
            <ul className="list-disc pl-4">
              {c[s.key].map((i) => (
                <li key={i.point}>{i.point}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

export default async function ComparePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const r = await loadResearchOr404(user.id, id);
  const progress = progressOf(r);
  const comp = comparisonOf(r);
  const learning = user.assistMode === "learning";
  const finalized = r.comparison?.finalizedAt ?? null;
  const ai = (r.comparison?.aiSnapshot as unknown as ComparisonContent | null) ?? null;
  const options = evidencePostsOf(r).map((p) => ({ label: evidenceLabel(p), username: p.username, hook: p.hook }));
  const usage = await aiUsageToday(user.id);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href={`/research/${id}/analysis`} className="text-sm text-coral hover:underline">
          ← 投稿ごとの分析
        </Link>
        <h1 className="text-xl font-bold">横断比較</h1>
        <p className="text-xs text-muted-foreground">{r.targetDesc}</p>
      </div>
      <ResearchSteps id={id} current="compare" progress={progress} finalized={!!finalized} />
      <Flash msg={sp.msg} error={sp.error} />

      {!progress.canCompare ? (
        <Card data-testid="compare-locked">
          <CardContent className="space-y-3 p-6 text-sm">
            <p className="flex items-center gap-2 font-semibold">
              <Lock className="h-4 w-4" />
              まだ横断比較に進めません
            </p>
            <ul className="list-disc space-y-1 pl-5">
              {progress.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button asChild size="sm" variant="outline">
                <Link href={`/research/${id}`}>アカウントを追加する</Link>
              </Button>
              {progress.posts > 0 && (
                <Button asChild size="sm" variant="outline">
                  <Link href={`/research/${id}/analysis`}>分析を続ける</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>①共通点 ②違い ③借りる型 ④空いているところ</CardTitle>
                {finalized ? (
                  <Badge variant="success" data-testid="comparison-finalized">
                    {formatTz(finalized, user.timezone, "M/d HH:mm")} に確定
                  </Badge>
                ) : (
                  <Badge variant="muted">未確定</Badge>
                )}
              </div>
              <CardDescription>
                どの項目にも「根拠の投稿」を1つ以上付けてください。根拠のない一般論は確定できません。反応の数を比べるときは、フォロワー数の差も考えましょう。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!learning && r.comparison?.author !== "user" && (
                <form action={draftComparisonAction} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="researchId" value={id} />
                  <Button type="submit" size="sm" variant="secondary" data-testid="draft-comparison">
                    <Sparkles className="h-4 w-4" />
                    {comp ? "AIの下書きを作り直す" : "AIで下書きする"}
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {aiCostNote(usage)}
                  </span>
                </form>
              )}
              {r.comparison?.author === "ai" && (
                <p className="rounded-xl border border-sky/40 bg-sky-soft px-4 py-3 text-sm" role="note">
                  AIの下書きです。根拠の投稿を開いて確かめ、自分の言葉に直してから「確定する」を押してください。
                </p>
              )}
              <ComparisonEditor key={r.comparison?.updatedAt.toISOString() ?? "new"} researchId={id} initial={comp ?? EMPTY} options={options} />
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>書き出し</CardTitle>
                <CardDescription>参考シートと同じ9列の表です。xlsx には横断比較のシートも入ります</CardDescription>
              </CardHeader>
              <CardContent>
                <ExportButtons id={id} />
              </CardContent>
            </Card>

            {finalized && (
              <Card>
                <CardHeader>
                  <CardTitle>投稿案づくりへ</CardTitle>
                  <CardDescription>確定した「借りる型」と「空いているところ」を、AIの投稿案づくりに引き継ぎます</CardDescription>
                </CardHeader>
                <CardContent>
                  <Button asChild size="sm">
                    <Link href={`/drafts/new?researchId=${id}`} data-testid="use-comparison">
                      <PenSquare className="h-4 w-4" />
                      この型で投稿案を作る
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            )}

            {learning && r.comparison?.author === "user" && (
              <Card>
                <CardContent className="space-y-2 p-4">
                  <form action={compareComparisonAction}>
                    <input type="hidden" name="researchId" value={id} />
                    <Button type="submit" size="sm" variant="secondary" data-testid="compare-comparison">
                      <Sparkles className="h-4 w-4" />
                      {ai ? "AIの見立てを作り直す" : "AIの見立てと比べる"}
                    </Button>
                  </form>
                  <p className="text-xs text-muted-foreground">自分で書いた横断比較と、AIの見立てを並べます（{aiCostNote()}）</p>
                </CardContent>
              </Card>
            )}

            {ai && r.comparison?.author === "user" && (
              <Card data-testid="ai-comparison">
                <CardHeader>
                  <CardTitle>AIの見立て</CardTitle>
                </CardHeader>
                <CardContent>
                  <AiView c={ai} />
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

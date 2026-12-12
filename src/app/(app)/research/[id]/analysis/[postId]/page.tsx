import { aiCostNote } from "@/lib/ai/cost-note";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Sparkles } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { requireUser } from "@/lib/auth/session";
import { progressOf, toAnalysisLike } from "@/lib/research/service";
import { loadResearchOr404 } from "@/lib/research/load";
import { formatStructure, missingAnalysisFields, patternLabel, type StructureStep } from "@/lib/research/core";
import type { PostAnalysisOutput } from "@/lib/ai/schemas";
import { firstLine } from "@/lib/checks/text";
import { aiUsageToday } from "@/lib/ai/usage";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AnalysisEditor } from "@/components/app/analysis-editor";
import { AnalysisStatus, Flash, ResearchSteps, SheetExample } from "@/components/app/research-ui";
import { compareAnalysisAction, draftAnalysisAction } from "@/server/research-actions";

export const maxDuration = 120;

export default async function AnalysisEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; postId: string }>;
  searchParams: Promise<{ msg?: string; error?: string }>;
}) {
  const user = await requireUser();
  const { id, postId } = await params;
  const sp = await searchParams;
  const r = await loadResearchOr404(user.id, id);
  const flat = r.accounts.flatMap((a) => a.posts.map((p) => ({ p, a })));
  const idx = flat.findIndex((x) => x.p.id === postId);
  if (idx < 0) notFound();
  const { p: post, a: account } = flat[idx];
  const prev = flat[idx - 1]?.p.id;
  const next = flat[idx + 1]?.p.id;
  const analysis = post.analysis;
  const like = toAnalysisLike(analysis);
  const missing = like ? missingAnalysisFields(like) : [];
  const complete = !!like && missing.length === 0;
  const learning = user.assistMode === "learning";
  const ai = (analysis?.aiSnapshot as unknown as PostAnalysisOutput | null) ?? null;
  // 学習モードでは、AIの見立ては自分で書き終えてから見せる
  const showAi = ai && (!learning || complete) && analysis?.author === "user";
  const back = `/research/${id}/analysis/${postId}`;
  const usage = await aiUsageToday(user.id);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href={`/research/${id}/analysis`} className="text-sm text-coral hover:underline">
          ← 分析の一覧（9列の表）
        </Link>
        <h1 className="text-xl font-bold">
          @{account.username} の投稿を分析する <span className="text-sm font-normal text-muted-foreground">（{idx + 1}/{flat.length}）</span>
        </h1>
      </div>
      <ResearchSteps id={id} current="analysis" progress={progressOf(r)} finalized={!!r.comparison?.finalizedAt} />
      <Flash msg={sp.msg} error={sp.error} />

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>分析</CardTitle>
              <AnalysisStatus analysis={like} />
            </div>
            <CardDescription>{learning ? "学習モード: AIの下書きは出しません。書き終えたら、AIの見立てと比べられます" : "時短モード: AIが下書きし、あなたが直します"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {analysis && missing.length > 0 && (
              <p className="rounded-xl border border-warning/30 bg-amber-50 px-4 py-2 text-sm text-warning" data-testid="analysis-missing">
                まだ足りない項目: {missing.join("、")}
              </p>
            )}
            {!learning && (!analysis || analysis.author === "ai") && (
              <form action={draftAnalysisAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="postId" value={post.id} />
                <input type="hidden" name="researchId" value={id} />
                <input type="hidden" name="back" value={back} />
                <Button type="submit" size="sm" variant="secondary" data-testid="draft-analysis">
                  <Sparkles className="h-4 w-4" />
                  {analysis ? "AIの下書きを作り直す" : "AIで下書きする"}
                </Button>
                <span className="text-xs text-muted-foreground">
                  {aiCostNote(usage)}
                </span>
              </form>
            )}
            <AnalysisEditor
              key={analysis?.updatedAt.toISOString() ?? "new"}
              postId={post.id}
              isAiDraft={analysis?.author === "ai"}
              initial={{
                hook: analysis?.hook || firstLine(post.text),
                structure: ((analysis?.structure as unknown as StructureStep[] | undefined) ?? []).map((s) => ({ role: s.role, device: s.device, text_excerpt: s.text_excerpt })),
                funnelPlacement: analysis?.funnelPlacement ?? "",
                funnelCta: analysis?.funnelCta ?? "",
                funnelLinkTarget: analysis?.funnelLinkTarget ?? "",
                funnelOffer: analysis?.funnelOffer ?? "",
                funnelVerified: analysis?.funnelVerified ?? false,
                insightFact: analysis?.insightFact ?? "",
                insightReason: analysis?.insightReason ?? "",
                insightIfMe: analysis?.insightIfMe ?? "",
                whyReadToEnd: analysis?.whyReadToEnd ?? "",
                pattern: analysis?.pattern ?? null,
              }}
            />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>投稿</CardTitle>
              <CardDescription>
                <a href={post.postUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
                  Threadsで開く <ExternalLink className="h-3 w-3" />
                </a>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="whitespace-pre-line rounded-xl bg-muted/50 p-3" data-testid="post-text">
                {post.text}
              </p>
              <p className="text-xs text-muted-foreground">
                いいね{post.likes ?? "—"}・返信{post.replies ?? "—"}
                {post.countsCheckedOn ? `（${formatInTimeZone(post.countsCheckedOn, "UTC", "yyyy/MM/dd")}時点）` : ""}
                {account.followerCount != null ? ` ・ フォロワー ${account.followerCount.toLocaleString()}人` : ""}
              </p>
              {account.biography && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">プロフィール文</p>
                  <p className="whitespace-pre-line text-xs">{account.biography}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {learning && complete && (
            <Card>
              <CardContent className="space-y-2 p-4 text-sm">
                <form action={compareAnalysisAction}>
                  <input type="hidden" name="postId" value={post.id} />
                  <input type="hidden" name="researchId" value={id} />
                  <input type="hidden" name="back" value={back} />
                  <Button type="submit" size="sm" variant="secondary" data-testid="compare-analysis">
                    <Sparkles className="h-4 w-4" />
                    {ai ? "AIの見立てを作り直す" : "AIの見立てと比べる"}
                  </Button>
                </form>
                <p className="text-xs text-muted-foreground">自分の分析を書き終えたので、AIの見立てと並べて比べられます（{aiCostNote()}）</p>
              </CardContent>
            </Card>
          )}

          {showAi && (
            <Card data-testid="ai-view">
              <CardHeader>
                <CardTitle>AIの見立て</CardTitle>
                <CardDescription>自分の分析と違うところを探してみてください</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p>
                  <span className="font-semibold">構成: </span>
                  <span className="whitespace-pre-line">{formatStructure(ai.structure)}</span>
                </p>
                <p>
                  <span className="font-semibold">集客導線: </span>置き場所={ai.funnel.placement}／CTA={ai.funnel.cta}／リンク先={ai.funnel.link_target}／オファー={ai.funnel.offer}
                </p>
                <p>
                  <span className="font-semibold">気づき: </span>事実={ai.insight_draft.fact}／理由={ai.insight_draft.reason}／自分なら={ai.insight_draft.if_me}
                </p>
                <p>
                  <span className="font-semibold">パターン: </span>
                  {patternLabel(ai.pattern)}
                </p>
              </CardContent>
            </Card>
          )}

          <SheetExample />

          <div className="flex justify-between text-sm">
            {prev ? (
              <Link href={`/research/${id}/analysis/${prev}`} className="text-coral hover:underline">
                ← 前の投稿
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link href={`/research/${id}/analysis/${next}`} className="text-coral hover:underline" data-testid="next-post">
                次の投稿 →
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

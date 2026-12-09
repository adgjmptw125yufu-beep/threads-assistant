import Link from "next/link";
import { Search } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { loadResearchOr404 } from "@/lib/research/load";
import { progressOf } from "@/lib/research/service";
import { hasApiScopes, loadCandidates, MAX_LOOKUPS, type PublicHit } from "@/lib/research/api-mode";
import { quotaView } from "@/lib/research/quota-view";
import { firstLine } from "@/lib/checks/text";
import { formatTz } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CandidatePicker } from "@/components/app/research-forms";
import { Flash, QuotaMeter, ResearchSteps } from "@/components/app/research-ui";
import { collectCandidatesAction } from "@/server/research-actions";

export const maxDuration = 300;

export default async function CandidatesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const r = await loadResearchOr404(user.id, id);
  const progress = progressOf(r);
  const account = user.account;
  const apiReady = r.mode === "api" && account?.fetchMode === "api" && hasApiScopes(account.scopes);
  const [candidates, quota, manualCount] = await Promise.all([
    loadCandidates(user.id, id),
    quotaView(user.id),
    prisma.competitorAccount.count({ where: { researchId: id, source: "manual", selected: true } }),
  ]);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href={`/research/${id}`} className="text-sm text-coral hover:underline">
          ← アカウントと参考投稿
        </Link>
        <h1 className="text-xl font-bold">候補アカウントを選ぶ</h1>
        <p className="text-xs text-muted-foreground">
          {r.targetDesc} ・ キーワード: {r.keywords.join("、")}
        </p>
      </div>
      <ResearchSteps id={id} current="accounts" progress={progress} finalized={!!r.comparison?.finalizedAt} />
      <Flash msg={sp.msg} error={sp.error} />

      {!apiReady ? (
        <Card>
          <CardContent className="space-y-2 p-6 text-sm">
            <p className="font-semibold">この競合分析は手入力モードです</p>
            <p className="text-muted-foreground">
              候補を自動で集めるには、Metaの審査でキーワード検索とプロフィール取得が承認されたあと、
              <Link href="/settings" className="text-coral hover:underline">設定</Link>で取得モードを「API」にして、新しく競合分析を作ってください。
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>キーワードから候補を集める</CardTitle>
              <CardDescription>
                キーワードごとに「人気（TOP）」と「新着（RECENT）」の両方で検索し、投稿者ごとにまとめます。投稿の多い{MAX_LOOKUPS}アカウントまで、公開プロフィール（フォロワー数・直近7日の反応）を取ります。同じ検索は24時間キャッシュするので、上限を使いません。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <QuotaMeter quota={quota} />
              <form action={collectCandidatesAction} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="researchId" value={id} />
                <Button type="submit" data-testid="collect-candidates">
                  <Search className="h-4 w-4" />
                  {r.candidatesFetchedAt ? "もう一度集める" : "候補を集める"}
                </Button>
                <span className="text-xs text-muted-foreground">
                  検索 {r.keywords.length * 2}回（キャッシュがあれば0回）
                  {r.candidatesFetchedAt && ` ・ 前回 ${formatTz(r.candidatesFetchedAt, user.timezone, "M/d HH:mm")}`}
                </span>
              </form>
            </CardContent>
          </Card>

          {candidates.length > 0 ? (
            <CandidatePicker
              researchId={id}
              manualCount={manualCount}
              candidates={candidates.map((c) => {
                const w = c.weeklyStats as { likes?: number | null; replies?: number | null; views?: number | null; name?: string | null } | null;
                return {
                  id: c.id,
                  username: c.username,
                  profileUrl: c.profileUrl,
                  name: w?.name ?? null,
                  followerCount: c.followerCount,
                  biography: c.biography,
                  hitCount: c.hitCount,
                  lookupError: c.lookupError,
                  weekly: w ? { likes: w.likes ?? null, replies: w.replies ?? null, views: w.views ?? null } : null,
                  hooks: ((c.searchHits as unknown as PublicHit[] | null) ?? []).slice(0, 2).map((h) => firstLine(h.text)),
                  selected: c.selected,
                  locked: c._count.posts > 0,
                };
              })}
            />
          ) : (
            r.candidatesFetchedAt && <p className="text-sm text-muted-foreground">候補が見つかりませんでした。キーワードを短くするか、別の言い方を試してください。</p>
          )}
        </>
      )}
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { EyeOff, MessageCircle, PenSquare, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { fmtNum, fmtRate } from "@/lib/insights/analytics";
import { engagementRate, hasEnoughViews, replyRate } from "@/lib/metrics";
import { replyStats, storedReplies } from "@/lib/insights/replies";
import type { ReplySummaryOutput } from "@/lib/ai/schemas";
import { getPattern } from "@/lib/patterns";
import { formatTz } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatTile } from "@/components/app/stat-tile";
import { Flash } from "@/components/app/research-ui";
import { fetchRepliesAction, summarizeRepliesAction } from "@/server/insights-actions";

export default async function PostDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const post = await prisma.ownPost.findFirst({
    where: { id, account: { userId: user.id } },
    include: { metrics: { orderBy: { capturedAt: "desc" }, take: 1 }, draft: { select: { sourceResearchId: true, sourceReportId: true } } },
  });
  if (!post) notFound();
  const m = post.metrics[0];
  const enough = !!m && hasEnoughViews(m);
  const replies = storedReplies(post.replies);
  const stats = replyStats(replies);
  const summary = post.replySummary as ReplySummaryOutput | null;
  const tz = user.timezone;

  return (
    <div className="space-y-4">
      <Link href="/insights/posts" className="text-sm text-coral hover:underline">← 投稿の一覧</Link>
      <Flash msg={sp.msg} error={sp.error} />

      <Card>
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{formatTz(post.postedAt, tz, "yyyy/M/d（EEE）HH:mm")}</span>
            {post.pattern && <Badge variant="muted">{getPattern(post.pattern).label}</Badge>}
            {post.draft?.sourceResearchId && <Badge variant="sky" data-testid="origin-research">競合分析の「借りる型」から</Badge>}
            {post.draft?.sourceReportId && <Badge variant="sky" data-testid="origin-report">改善レポートから</Badge>}
            {post.permalink && (
              <a href={post.permalink} target="_blank" rel="noopener noreferrer" className="text-coral hover:underline">Threadsで開く</a>
            )}
          </div>
          <p className="whitespace-pre-line text-sm" data-testid="post-text">{post.text || "（本文なし）"}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <StatTile label="表示" value={fmtNum(m?.views)} />
            <StatTile label="いいね" value={fmtNum(m?.likes)} />
            <StatTile label="返信" value={fmtNum(m?.replies)} />
            <StatTile label="エンゲージメント率" value={enough ? fmtRate(engagementRate(m!)) : "—"} />
            <StatTile label="返信率" value={enough ? fmtRate(replyRate(m!), 2) : "—"} />
          </div>
        </CardContent>
      </Card>

      <Card data-testid="replies">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><MessageCircle className="h-4 w-4" />返信</CardTitle>
          <CardDescription>
            この投稿への返信を、返信への返信も含めて取得します（threads_read_replies）。取得した返信は、この投稿の分析にだけ使います。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={fetchRepliesAction} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="postId" value={post.id} />
            <Button type="submit" variant="secondary" size="sm" data-testid="fetch-replies">
              {post.repliesFetchedAt ? "取り直す" : "返信を取得"}
            </Button>
            {post.repliesFetchedAt && <span className="text-xs text-muted-foreground">{formatTz(post.repliesFetchedAt, tz, "M/d HH:mm")}に取得</span>}
          </form>

          {post.repliesFetchedAt && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="reply-stats">
                <StatTile label="他の人からの返信" value={String(stats.fromOthers)} />
                <StatTile label="返信してくれた人" value={`${stats.people}人`} />
                <StatTile label="質問" value={String(stats.questions)} />
                <StatTile label="まだ答えていない質問" value={String(stats.unanswered.length)} testId="unanswered-count" />
              </div>

              {stats.unanswered.length > 0 && (
                <div className="rounded-xl border border-warning/40 bg-amber-50 p-3 text-sm">
                  <p className="mb-1 text-xs font-semibold">まだ答えていない質問（答えると会話が続き、返信率が上がりやすくなります）</p>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {groupByText(stats.unanswered).slice(0, 5).map(([text, n]) => (
                      <li key={text}>{text}{n > 1 && <span className="ml-1 text-xs text-muted-foreground">（{n}人）</span>}</li>
                    ))}
                  </ul>
                </div>
              )}

              {replies.length > 0 ? (
                <details className="rounded-xl border border-border px-3 py-2 text-sm" open={replies.length <= 10}>
                  <summary className="cursor-pointer text-xs text-muted-foreground">すべての返信（{replies.length}件）</summary>
                  <ul className="mt-2 divide-y divide-border/60">
                    {replies.map((r) => (
                      <li key={r.id} className={`py-2 ${r.hidden ? "opacity-50" : ""} ${r.repliedTo && r.repliedTo !== post.mediaId ? "pl-5" : ""}`} data-testid="reply">
                        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{r.mine ? "あなた" : r.username ? `@${r.username}` : "（非公開のアカウント）"}</span>
                          {r.timestamp && <span>{formatTz(new Date(r.timestamp.replace(/\+0000$/, "Z")), tz, "M/d HH:mm")}</span>}
                          {r.hidden && <span className="flex items-center gap-1"><EyeOff className="h-3 w-3" />非表示（分析に使いません）</span>}
                        </p>
                        <p className="whitespace-pre-line">{r.text}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p className="text-sm text-muted-foreground">まだ返信はありません。</p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {post.repliesFetchedAt && stats.fromOthers >= 3 && (
        <Card data-testid="reply-summary">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4" />返信の内容をまとめる</CardTitle>
            <CardDescription>AIに返信の本文だけを渡し（アカウント名は渡しません）、読み手が何に反応したかをまとめます。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {summary ? (
              <>
                <p>{summary.summary}</p>
                <ul className="space-y-2">
                  {summary.themes.map((t) => (
                    <li key={t.theme} className="rounded-xl bg-muted/50 px-3 py-2">
                      <p className="font-medium">{t.theme}<span className="ml-2 text-xs text-muted-foreground">{t.count}件</span></p>
                      {t.examples.map((e) => <p key={e} className="text-xs text-muted-foreground">「{e}」</p>)}
                    </li>
                  ))}
                </ul>
                {summary.next_post_ideas.length > 0 && (
                  <div>
                    <p className="mb-1 text-xs font-semibold text-muted-foreground">返信から考えた、次の投稿のテーマ</p>
                    <ul className="space-y-1.5">
                      {summary.next_post_ideas.map((idea) => (
                        <li key={idea} className="flex flex-wrap items-center gap-2">
                          <span>{idea}</span>
                          <Link href={`/drafts/new?theme=${encodeURIComponent(idea)}`} className="inline-flex items-center gap-1 text-xs text-coral hover:underline" data-testid="idea-to-draft">
                            <PenSquare className="h-3 w-3" />このテーマで投稿案を作る
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : null}
            <form action={summarizeRepliesAction}>
              <input type="hidden" name="postId" value={post.id} />
              <Button type="submit" size="sm" variant={summary ? "outline" : "default"} data-testid="summarize-replies">
                {summary ? "もう一度まとめる" : "AIでまとめる"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** 同じ文面の質問はまとめ、多い順に並べる */
function groupByText(list: { text: string }[]): [string, number][] {
  const m = new Map<string, number>();
  for (const r of list) m.set(r.text.trim(), (m.get(r.text.trim()) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

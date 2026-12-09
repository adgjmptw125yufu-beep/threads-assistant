import Link from "next/link";
import { ExternalLink, Search, Trash2 } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { requireUser } from "@/lib/auth/session";
import { progressOf, toAnalysisLike } from "@/lib/research/service";
import { loadResearchOr404 } from "@/lib/research/load";
import { MIN_ACCOUNTS } from "@/lib/research/core";
import { firstLine } from "@/lib/checks/text";
import { formatTz } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AccountForm, PickPostForm, PostForm, ResearchForm } from "@/components/app/research-forms";
import { AnalysisStatus, Flash, ResearchSteps } from "@/components/app/research-ui";
import { deleteAccountAction, deletePostAction, deleteResearchAction, fetchRecentPostsAction } from "@/server/research-actions";
import type { PublicHit } from "@/lib/research/api-mode";
import { formatTz as fmt } from "@/lib/time";

const ymd = (d: Date | null) => (d ? formatInTimeZone(d, "UTC", "yyyy-MM-dd") : null);
const md = (d: Date | null) => (d ? formatInTimeZone(d, "UTC", "yyyy/MM/dd") : "");

export default async function ResearchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const r = await loadResearchOr404(user.id, id);
  const progress = progressOf(r);
  const back = `/research/${id}`;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href="/research" className="text-sm text-coral hover:underline">
          ← 競合分析の一覧
        </Link>
        <h1 className="text-xl font-bold" data-testid="research-title">
          {r.targetDesc}
        </h1>
        <p className="text-xs text-muted-foreground">
          {formatTz(r.researchedOn, user.timezone, "yyyy/MM/dd")} に調査 ・ {r.mode === "api" ? "APIモード" : "手入力モード"} ・ キーワード: {r.keywords.join("、")}
        </p>
      </div>

      <ResearchSteps id={id} current="accounts" progress={progress} finalized={!!r.comparison?.finalizedAt} />
      <Flash msg={sp.msg} error={sp.error} />

      {r.mode === "api" && (
        <Card className="border-coral/40">
          <CardHeader>
            <CardTitle>キーワードから候補アカウントを選ぶ（APIモード）</CardTitle>
            <CardDescription>
              キーワード検索で見つかったアカウントから、分析するものを{MIN_ACCOUNTS}つ以上選びます。いいね数・返信数は公式APIで取れないため、参考投稿を選ぶときに入力します。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={`/research/${id}/candidates`} data-testid="go-candidates">
                <Search className="h-4 w-4" />
                {r.candidatesFetchedAt ? "候補を見る・選び直す" : "候補を集める"}
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{r.mode === "api" ? "自分で探して追加する" : "競合を探す"}</CardTitle>
          <CardDescription>
            Threadsでキーワードを検索して、反応が取れている投稿をしているアカウントを{MIN_ACCOUNTS}つ以上選びます。アプリがThreadsのページを読みに行くことはありません（見つけた内容はあなたが入力します）。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {r.keywords.map((k) => (
            <a
              key={k}
              href={`https://www.threads.com/search?q=${encodeURIComponent(k)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-3 py-1 text-xs hover:bg-muted"
            >
              <Search className="h-3 w-3" />
              {k}
              <ExternalLink className="h-3 w-3 text-muted-foreground" />
            </a>
          ))}
        </CardContent>
      </Card>

      {r.accounts.length === 0 && <p className="text-sm text-muted-foreground">まだアカウントがありません。下のフォームから追加してください。</p>}

      <ul className="space-y-4" data-testid="account-list">
        {r.accounts.map((a) => (
          <li key={a.id}>
            <Card data-testid="account-card" data-username={a.username}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <a href={a.profileUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold hover:underline">
                      @{a.username}
                      <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                    </a>
                    <p className="text-xs text-muted-foreground">
                      フォロワー {a.followerCount != null ? `${a.followerCount.toLocaleString()}人（${md(a.followerCountCheckedOn)}時点）` : "未入力"}
                      {a.pinnedPostUrl && (
                        <>
                          {" ・ "}
                          <a href={a.pinnedPostUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                            固定投稿
                          </a>
                        </>
                      )}
                    </p>
                    {a.biography && <p className="mt-1 line-clamp-2 whitespace-pre-line text-xs">{a.biography}</p>}
                  </div>
                  <form action={deleteAccountAction}>
                    <input type="hidden" name="accountId" value={a.id} />
                    <input type="hidden" name="back" value={back} />
                    <Button type="submit" variant="ghost" size="sm" aria-label={`@${a.username} を削除`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </form>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <details className="rounded-xl border border-border px-3 py-2 text-sm">
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground">アカウントの情報を直す</summary>
                  <div className="pt-3">
                    <AccountForm
                      researchId={id}
                      initial={{
                        id: a.id,
                        username: a.username,
                        followerCount: a.followerCount,
                        followerCountCheckedOn: ymd(a.followerCountCheckedOn),
                        biography: a.biography,
                        pinnedPostUrl: a.pinnedPostUrl,
                      }}
                    />
                  </div>
                </details>

                <div>
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">反応が取れている投稿（{a.posts.length}件）</p>
                  {a.posts.length === 0 ? (
                    <p className="text-sm text-warning">参考投稿が1件以上必要です</p>
                  ) : (
                    <ul className="divide-y divide-border rounded-xl border border-border">
                      {a.posts.map((p) => (
                        <li key={p.id} className="space-y-2 p-3" data-testid="post-row">
                          <div className="flex flex-wrap items-center gap-2">
                            <AnalysisStatus analysis={toAnalysisLike(p.analysis)} />
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.analysis?.hook || firstLine(p.text)}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            いいね{p.likes ?? "—"}・返信{p.replies ?? "—"}（{md(p.countsCheckedOn)}時点） ・{" "}
                            <a href={p.postUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                              投稿を開く
                            </a>
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button asChild size="sm" variant="secondary">
                              <Link href={`/research/${id}/analysis/${p.id}`} data-testid="open-analysis">
                                分析する
                              </Link>
                            </Button>
                            <form action={deletePostAction}>
                              <input type="hidden" name="postId" value={p.id} />
                              <input type="hidden" name="back" value={back} />
                              <Button type="submit" variant="ghost" size="sm">
                                削除
                              </Button>
                            </form>
                          </div>
                          <details className="text-sm">
                            <summary className="cursor-pointer text-xs text-muted-foreground">URL・本文・反応の数を直す</summary>
                            <div className="pt-3">
                              <PostForm
                                researchId={id}
                                accountId={a.id}
                                username={a.username}
                                initial={{
                                  id: p.id,
                                  postUrl: p.postUrl,
                                  text: p.text,
                                  postedOn: ymd(p.postedAt),
                                  likes: p.likes,
                                  replies: p.replies,
                                  countsCheckedOn: ymd(p.countsCheckedOn),
                                }}
                              />
                            </div>
                          </details>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {a.source === "api" && (
                  <RecentPosts
                    researchId={id}
                    account={a}
                    back={back}
                    tz={user.timezone}
                    picked={new Set(a.posts.map((p) => p.postUrl))}
                  />
                )}
                <details className="rounded-xl border border-dashed border-border px-3 py-2" open={a.posts.length === 0 && a.source !== "api"}>
                  <summary className="cursor-pointer text-sm font-medium text-coral">＋ 参考投稿を追加</summary>
                  <div className="pt-3">
                    <PostForm researchId={id} accountId={a.id} username={a.username} />
                  </div>
                </details>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      <Card>
        <CardHeader>
          <CardTitle>アカウントを追加</CardTitle>
          <CardDescription>
            いま {r.accounts.length} アカウント（横断比較には、参考投稿のあるアカウントが{MIN_ACCOUNTS}つ以上必要です）
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AccountForm researchId={id} />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          {progress.posts > 0 ? (
            <Button asChild>
              <Link href={`/research/${id}/analysis`} data-testid="go-analysis">
                投稿ごとの分析へ
              </Link>
            </Button>
          ) : (
            "参考投稿を追加すると、分析に進めます"
          )}
        </div>
      </div>

      <details className="rounded-2xl border border-border bg-white px-5 py-3">
        <summary className="cursor-pointer text-sm font-medium">調査の設定を直す・削除する</summary>
        <div className="space-y-4 pt-4">
          <ResearchForm initial={{ id, targetDesc: r.targetDesc, keywords: r.keywords }} />
          <form action={deleteResearchAction}>
            <input type="hidden" name="researchId" value={id} />
            <Button type="submit" variant="outline" size="sm" className="text-danger">
              この競合分析を削除する
            </Button>
          </form>
        </div>
      </details>
    </div>
  );
}

function RecentPosts({
  researchId,
  account,
  back,
  tz,
  picked,
}: {
  researchId: string;
  account: { id: string; username: string; recentPosts: unknown; searchHits: unknown; recentPostsFetchedAt: Date | null };
  back: string;
  tz: string;
  picked: Set<string>;
}) {
  const recent = (account.recentPosts as PublicHit[] | null) ?? null;
  const pool = (recent ?? (account.searchHits as PublicHit[] | null) ?? []).filter((h) => {
    const code = h.permalink.split("/post/")[1]?.split(/[?/]/)[0];
    return ![...picked].some((u) => u.endsWith(`/post/${code}`));
  });
  return (
    <div className="space-y-2 rounded-xl border border-sky/40 bg-sky-soft/40 p-3" data-testid="recent-posts">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold">
          {recent ? `最近の投稿（${account.recentPostsFetchedAt ? fmt(account.recentPostsFetchedAt, tz, "M/d HH:mm") : ""}に取得）` : "検索で見つかった投稿"}
        </p>
        <form action={fetchRecentPostsAction}>
          <input type="hidden" name="researchId" value={researchId} />
          <input type="hidden" name="accountId" value={account.id} />
          <input type="hidden" name="back" value={back} />
          <Button type="submit" size="sm" variant="outline" data-testid="fetch-recent">
            {recent ? "取り直す" : "最近の投稿を取得"}
          </Button>
        </form>
      </div>
      {pool.length === 0 ? (
        <p className="text-xs text-muted-foreground">{recent ? "選べる投稿はもうありません" : "「最近の投稿を取得」を押してください"}</p>
      ) : (
        <ul className="space-y-2">
          {pool.slice(0, 10).map((h) => (
            <li key={h.id} className="space-y-1.5 rounded-lg bg-white p-2.5" data-testid="recent-post">
              <p className="line-clamp-2 whitespace-pre-line text-sm">{h.text}</p>
              <p className="text-xs text-muted-foreground">
                {h.timestamp ? fmt(new Date(h.timestamp.replace(/\+0000$/, "Z")), tz, "yyyy/MM/dd") : ""} ・{" "}
                <a href={h.permalink} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  開いて反応の数を見る
                </a>
              </p>
              <PickPostForm researchId={researchId} accountId={account.id} hitId={h.id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

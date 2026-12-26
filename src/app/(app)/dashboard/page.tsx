import { Fragment } from "react";
import { CONCEPT_FIELDS } from "@/lib/concept-fields";
import { aiProvider } from "@/lib/ai/provider";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { daysUntil, formatTz } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PatternPill, PatternTable } from "@/components/pattern-pill";
import { StatTile } from "@/components/app/stat-tile";
import { loadInsightsView } from "@/lib/insights/view";
import { fmtNum, fmtRate, periodOverview } from "@/lib/insights/analytics";
import type { ReportContent } from "@/lib/insights/report";
import { ScheduleStatusBadge } from "@/components/app/status-badge";
import { markNotificationsReadAction } from "@/server/draft-actions";
import { CheckCircle2, Circle } from "lucide-react";
import { LoopCard } from "@/components/app/loop-card";
import { refreshProfileAction } from "@/server/settings-actions";
import { loadLoopFacts } from "@/lib/loop/status";
import { taskLabel } from "@/lib/ai/registry";
import { Prisma } from "@prisma/client";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ profile?: string }> }) {
  const user = await requireUser();
  const { profile: profileResult } = await searchParams;
  const account = user.account;
  const notifications = await prisma.notification.findMany({
    where: { userId: user.id, readAt: null },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  const now = new Date();
  const weekLater = new Date(now.getTime() + 7 * 86_400_000);
  const upcoming = await prisma.scheduledPost.findMany({
    where: { userId: user.id, OR: [{ status: { in: ["scheduled", "publishing"] }, runAt: { lt: weekLater } }, { status: "failed" }] },
    orderBy: { runAt: "asc" },
    take: 8,
    include: { draft: { select: { id: true, pattern: true, hook: true } } },
  });
  const draftCount = await prisma.postDraft.count({ where: { userId: user.id } });
  const scheduledCount = await prisma.scheduledPost.count({ where: { userId: user.id, status: { in: ["scheduled", "publishing", "published"] } } });

  const view = await loadInsightsView(user.id, user.timezone, 7, now);
  const week = periodOverview(view.posts, view.daily, view.start, view.end, user.timezone).current;
  const latestReport = await prisma.improvementReport.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
  const latestImprovement = (latestReport?.content as unknown as ReportContent | undefined)?.improvements?.[0];

  const loopFacts = await loadLoopFacts(user.id);
  const aiPending = await prisma.aiRequest.findMany({ where: { userId: user.id, status: "pending", resume: { not: Prisma.DbNull } }, orderBy: { createdAt: "desc" }, take: 3 });
  const finalizedComparison = await prisma.crossComparison.count({ where: { research: { userId: user.id }, finalizedAt: { not: null } } });

  const todos = [
    { done: !!account && !account.needsReauth, label: "Threadsアカウントを連携する", href: "/settings" },
    { done: !!user.concept, label: "アカウント設計を作る", href: "/onboarding/concept" },
    { done: finalizedComparison > 0, label: "競合を5アカウント分析して、横断比較を確定する", href: "/research" },
    { done: draftCount > 0, label: "5パターンの投稿案を作る", href: "/drafts/new" },
    { done: scheduledCount > 0, label: "投稿案を1つ予約する", href: "/drafts" },
    { done: !!account?.postsImportedAt, label: "過去の投稿と指標を取り込む", href: "/insights" },
    { done: !!latestReport, label: "改善レポートを作る", href: "/reports" },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">ホーム</h1>

      {account && (
        <Card data-testid="profile-card">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
            {account.profilePictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={account.profilePictureUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-coral-soft text-xl font-bold text-coral">
                {(account.name ?? account.username).slice(0, 1)}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-semibold">{account.name ?? account.username}</span>
                {account.isVerified && <Badge variant="sky">認証済み</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">@{account.username}</p>
              {account.biography && <p className="whitespace-pre-wrap text-sm">{account.biography}</p>}
            </div>
            <div className="space-y-1 text-xs text-muted-foreground sm:text-right">
              <p>
                トークン期限: {formatTz(account.tokenExpiresAt, user.timezone, "yyyy/MM/dd")}（あと
                {Math.max(0, daysUntil(account.tokenExpiresAt))}日・自動更新）
              </p>
              {account.permissionExpiresAt && daysUntil(account.permissionExpiresAt) <= 14 && (
                <p className="text-warning">
                  非公開アカウントの場合、{formatTz(account.permissionExpiresAt, user.timezone, "yyyy/MM/dd")}までに再連携が必要です
                </p>
              )}
              {!account.needsReauth && account.tokenCiphertext && (
                <form action={refreshProfileAction}>
                  <Button type="submit" variant="outline" size="sm" data-testid="refresh-profile">プロフィールを更新</Button>
                </form>
              )}
              {profileResult === "ok" && <p className="text-success" role="status">Threadsの最新のプロフィールを取り込みました</p>}
              {profileResult === "error" && <p className="text-danger" role="alert">取り込めませんでした。少し待ってからもう一度押してください</p>}
              {profileResult === "reauth" && <p className="text-danger" role="alert">連携が切れています。設定画面から再連携してください</p>}
            </div>
          </CardContent>
        </Card>
      )}

      {aiPending.length > 0 && (
        <Card data-testid="ai-pending">
          <CardContent className="flex flex-wrap items-center gap-3 p-4 text-sm">
            <span className="font-semibold">途中のAIへの依頼</span>
            {aiPending.map((r) => (
              <Link key={r.id} href={`/ai/${r.id}`} className="text-coral hover:underline">
                {taskLabel(r.task)}（{formatTz(r.createdAt, user.timezone, "M/d HH:mm")}）
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      <LoopCard facts={loopFacts} latestReportId={latestReport?.id ?? null} />

      {notifications.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>お知らせ</CardTitle>
              <form action={markNotificationsReadAction}>
                <Button type="submit" size="sm" variant="ghost">すべて既読にする</Button>
              </form>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {notifications.map((n) => (
                <li key={n.id} className="flex items-start justify-between gap-3">
                  <span>{n.message}</span>
                  {n.link && (
                    <Link href={n.link} className="shrink-0 text-coral hover:underline">
                      開く
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Card data-testid="recent-metrics">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>直近7日の指標</CardTitle>
              <Link href="/insights?period=7" className="text-sm text-coral hover:underline">分析を見る</Link>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <StatTile label="投稿数" value={fmtNum(week.posts)} />
            <StatTile label="平均表示回数" value={fmtNum(week.avgViews)} />
            <StatTile label="エンゲージメント率" value={fmtRate(week.engagementRate)} />
            <StatTile label="フォロワー増加数" value={week.followerGrowth == null ? "—" : `${week.followerGrowth >= 0 ? "+" : ""}${fmtNum(week.followerGrowth)}`} />
          </CardContent>
        </Card>
        <Card data-testid="latest-report">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>最新の改善案</CardTitle>
              <Link href="/reports" className="text-sm text-coral hover:underline">レポート一覧</Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {latestReport ? (
              <>
                <p className="text-muted-foreground">{latestReport.summary}</p>
                {latestImprovement && (
                  <div className="rounded-xl bg-coral-soft px-3 py-2">
                    <p className="font-semibold">{latestImprovement.what}</p>
                    <p className="text-xs text-muted-foreground">根拠: {latestImprovement.evidence}</p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm"><Link href={`/drafts/new?reportId=${latestReport.id}&focus=0`}>この案で投稿を作る</Link></Button>
                  <Button asChild size="sm" variant="outline"><Link href={`/reports/${latestReport.id}`}>くわしく見る</Link></Button>
                </div>
              </>
            ) : (
              <p className="text-muted-foreground">{aiProvider() === "manual" ? "まだレポートがありません。毎週お知らせするので、レポート画面から作ってください。" : "まだレポートがありません。投稿を取り込むと、毎週自動で作られます。"}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card data-testid="upcoming-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>今週の予約</CardTitle>
            <Link href="/schedule" className="text-sm text-coral hover:underline">カレンダーで見る</Link>
          </div>
        </CardHeader>
        <CardContent>
          {upcoming.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
              <span>この先7日間の予約はありません。</span>
              <Button asChild size="sm"><Link href="/drafts/new">投稿案を作る</Link></Button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {upcoming.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="w-28 shrink-0 font-semibold tabular-nums">{formatTz(i.runAt, user.timezone, "M/d（EEE）HH:mm")}</span>
                  <PatternPill pattern={i.draft.pattern} />
                  <Link href={`/drafts/${i.draft.id}`} className="min-w-0 flex-1 truncate hover:underline">{i.draft.hook}</Link>
                  <ScheduleStatusBadge status={i.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>やることリスト</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {todos.map((t) => (
                <li key={t.label} className="flex items-center gap-2">
                  {t.done ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Circle className="h-4 w-4 text-muted-foreground" />}
                  {t.href && !t.done ? (
                    <Link href={t.href} className="hover:underline">{t.label}</Link>
                  ) : (
                    <span className={t.done ? "text-muted-foreground line-through" : ""}>{t.label}</span>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>アカウント設計</CardTitle>
            <CardDescription>AIは、この設計に沿って投稿を書きます</CardDescription>
          </CardHeader>
          <CardContent>
            {user.concept ? (
              <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5 text-sm" data-testid="concept-summary">
                {CONCEPT_FIELDS.map((f) => (
                  <Fragment key={f.key}>
                    <dt className="text-muted-foreground">{f.label}</dt>
                    <dd className="line-clamp-2 whitespace-pre-line">{user.concept![f.key] || "—"}</dd>
                  </Fragment>
                ))}
                <dt className="text-muted-foreground">NGワード</dt>
                <dd>{user.concept.ngWords.join("、") || "—"}</dd>
              </dl>
            ) : (
              <Button asChild>
                <Link href="/onboarding/concept">アカウント設計を作る</Link>
              </Button>
            )}
            {user.concept && (
              <Link href="/onboarding/concept" className="mt-3 inline-block text-sm text-coral hover:underline">
                編集する
              </Link>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>5つの投稿パターン</CardTitle>
          <CardDescription>どれも「フック → 共感 → 価値 → 行動」の流れは同じ。違うのは、どこを太くするか。</CardDescription>
        </CardHeader>
        <CardContent>
          <PatternTable />
        </CardContent>
      </Card>
    </div>
  );
}

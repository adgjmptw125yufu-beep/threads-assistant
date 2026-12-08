import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { daysUntil, formatTz } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PatternTable } from "@/components/pattern-pill";
import { CheckCircle2, Circle } from "lucide-react";

export default async function DashboardPage() {
  const user = await requireUser();
  const account = user.account;
  const notifications = await prisma.notification.findMany({
    where: { userId: user.id, readAt: null },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  const todos = [
    { done: !!account && !account.needsReauth, label: "Threadsアカウントを連携する", href: "/settings" },
    { done: !!user.concept, label: "発信コンセプトを設定する", href: "/onboarding/concept" },
    { done: false, label: "競合を5アカウント分析する（M4で追加）", href: null },
    { done: false, label: "5パターンの投稿案を作って予約する（M2で追加）", href: null },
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
            </div>
          </CardContent>
        </Card>
      )}

      {notifications.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>お知らせ</CardTitle>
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
            <CardTitle>発信コンセプト</CardTitle>
            <CardDescription>AIが投稿案や分析で使う前提です</CardDescription>
          </CardHeader>
          <CardContent>
            {user.concept ? (
              <dl className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">誰に</dt><dd>{user.concept.target}</dd>
                <dt className="text-muted-foreground">何を</dt><dd>{user.concept.what}</dd>
                <dt className="text-muted-foreground">強み・実績</dt><dd className="whitespace-pre-wrap">{user.concept.strengths}</dd>
                <dt className="text-muted-foreground">オファー</dt><dd>{user.concept.offer ?? "—"}</dd>
                <dt className="text-muted-foreground">口調</dt><dd>{user.concept.tone}</dd>
                <dt className="text-muted-foreground">NGワード</dt><dd>{user.concept.ngWords.join("、") || "—"}</dd>
              </dl>
            ) : (
              <Button asChild>
                <Link href="/onboarding/concept">コンセプトを設定する</Link>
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

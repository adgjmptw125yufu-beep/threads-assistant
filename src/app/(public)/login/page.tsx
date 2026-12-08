import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const PERMISSIONS: { scope: string; purpose: string }[] = [
  { scope: "threads_basic", purpose: "プロフィールの表示（すべての機能で必須）" },
  { scope: "threads_content_publish", purpose: "承認した投稿案を、予約した時刻に公開する" },
  { scope: "threads_manage_insights", purpose: "自分の投稿とアカウントの指標を取得して分析する" },
  { scope: "threads_read_replies / threads_manage_replies", purpose: "自分の投稿への返信を読み、反応の内容を分析する／続きの投稿" },
  { scope: "threads_keyword_search", purpose: "キーワードで公開投稿を検索し、競合候補を探す（審査後）" },
  { scope: "threads_profile_discovery", purpose: "競合の公開プロフィールと投稿を取得する（審査後）" },
];

const ERRORS: Record<string, string> = {
  denied: "連携がキャンセルされました。",
  state: "セキュリティ確認に失敗しました。もう一度お試しください。",
  token: "トークンの取得に失敗しました。もう一度お試しください。",
  permission: "必要な権限が許可されませんでした。",
  rate_limit: "APIの上限に達しています。しばらくしてからお試しください。",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getSessionUserId()) redirect("/dashboard");
  const { error } = await searchParams;
  const mock = env().THREADS_API_MODE === "mock";

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold">競合分析 → 投稿 → 振り返りを、1つのループに。</h1>
        <p className="text-sm text-muted-foreground">
          Threadsアカウントを連携すると、競合分析・AI投稿案と予約投稿・自分の投稿分析が使えます。
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-danger/30 bg-red-50 px-4 py-3 text-sm text-danger">
          {ERRORS[error] ?? "連携に失敗しました。もう一度お試しください。"}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Threadsでログイン</CardTitle>
          <CardDescription>公式の Threads API だけを使います。スクレイピングは行いません。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {mock && (
            <p className="rounded-lg bg-sky-soft px-3 py-2 text-xs text-sky-900">
              開発用モックモードです。実際のThreadsには接続せず、デモアカウントでログインします。
            </p>
          )}
          <Button asChild size="lg" className="w-full">
            <a href="/api/auth/threads/login">Threadsで連携してはじめる</a>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>お願いする権限と使い道</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm">
            {PERMISSIONS.map((p) => (
              <li key={p.scope} className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
                <code className="shrink-0 text-xs text-sky-800 sm:w-64">{p.scope}</code>
                <span>{p.purpose}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>データ取得モード</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            <Badge variant="sky">manual</Badge>{" "}
            Metaの審査前は、競合の投稿URL・本文・反応数を手で入力して分析します。
          </p>
          <p>
            <Badge>api</Badge>{" "}
            キーワード検索・プロフィール取得の審査が通ると、競合候補をAPIで自動で集めます（反応数だけ手入力）。
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

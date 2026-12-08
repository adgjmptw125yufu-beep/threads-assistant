import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { formatTz } from "@/lib/time";
import { deleteMyData, disconnectAccount } from "@/server/settings-actions";
import { PreferencesForm } from "@/components/app/preferences-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ disconnected?: string; deleteError?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const acc = user.account;
  const connected = !!acc && !!acc.tokenCiphertext && !acc.needsReauth;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-bold">設定</h1>

      <Card>
        <CardHeader>
          <CardTitle>Threadsの連携</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {sp.disconnected && <p className="text-success" role="status">連携を解除し、トークンを削除しました。</p>}
          {acc && (
            <div className="space-y-1">
              <p>
                @{acc.username}{" "}
                {connected ? <Badge variant="success">連携中</Badge> : <Badge variant="danger">未連携</Badge>}{" "}
                <Badge variant="sky">取得モード: {acc.fetchMode}</Badge>
              </p>
              {connected && (
                <p className="text-muted-foreground">
                  トークン期限: {formatTz(acc.tokenExpiresAt, user.timezone)}（期限の10日前に自動更新）
                </p>
              )}
              <p className="text-muted-foreground">許可した権限: {acc.scopes.join(", ")}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary">
              <a href="/api/auth/threads/login">{connected ? "再連携する" : "連携する"}</a>
            </Button>
            {connected && (
              <form action={disconnectAccount}>
                <Button type="submit" variant="outline">連携を解除する</Button>
              </form>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>表示と通知</CardTitle>
        </CardHeader>
        <CardContent>
          <PreferencesForm timezone={user.timezone} assistMode={user.assistMode} notifyEmail={user.notifyEmail} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>発信コンセプト</CardTitle>
        </CardHeader>
        <CardContent>
          <Link href="/onboarding/concept" className="text-sm text-coral hover:underline">コンセプトを編集する</Link>
        </CardContent>
      </Card>

      <Card className="border-danger/30">
        <CardHeader>
          <CardTitle className="text-danger">データの削除</CardTitle>
          <CardDescription>連携情報・分析・投稿案・予約など、このアプリのデータをすべて削除します。元に戻せません。</CardDescription>
        </CardHeader>
        <CardContent>
          {sp.deleteError && <p className="mb-2 text-sm text-danger" role="alert">ユーザー名が一致しません。</p>}
          {acc && (
            <form action={deleteMyData} className="flex flex-col gap-2 sm:flex-row">
              <Input name="confirm" placeholder={`確認のため ${acc.username} と入力`} aria-label="確認用のユーザー名" />
              <Button type="submit" variant="danger">すべて削除する</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

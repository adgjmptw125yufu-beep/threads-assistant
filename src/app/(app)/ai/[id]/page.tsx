import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { taskLabel } from "@/lib/ai/registry";
import { resumeBack, type Resume } from "@/server/ai-resume";
import { cancelAiRequestAction } from "@/server/ai-actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { AnswerForm, CopyPromptButton } from "@/components/app/ai-manual";

export default async function AiRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const req = await prisma.aiRequest.findFirst({ where: { id, userId: user.id } });
  if (!req) notFound();
  const back = resumeBack((req.resume as Resume | null) ?? null);
  const label = taskLabel(req.task);

  if (req.status !== "pending") {
    return (
      <Card>
        <CardContent className="space-y-3 p-6 text-sm">
          <p>{req.status === "done" ? "この依頼は完了しています。" : "この依頼は取りやめました。"}</p>
          <Button asChild variant="outline" size="sm"><Link href={back}>元の画面に戻る</Link></Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href={back} className="text-sm text-coral hover:underline">← 元の画面に戻る</Link>
        <h1 className="text-xl font-bold">AIに頼む: {label}</h1>
        <p className="text-sm text-muted-foreground">
          このアプリはAIのAPIを使わないので、費用はかかりません。依頼文を claude.ai（無料プラン・定額プランどちらでも）に貼り、返ってきた答えをここに貼り戻してください。
        </p>
      </div>

      {req.feedback && (
        <p className="rounded-xl border border-warning/40 bg-amber-50 px-4 py-3 text-sm" data-testid="ai-feedback">
          前の回答に足りないところがあったので、直してもらう指示を依頼文に足しました: {req.feedback}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>1. 依頼文をコピーする</CardTitle>
          <CardDescription>あなたの発信コンセプトや、分析に必要なデータが入っています。Threadsのアクセストークンなどの秘密の情報は入っていません。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <CopyPromptButton text={req.prompt} />
            <span className="text-xs text-muted-foreground">{req.prompt.length.toLocaleString()}文字</span>
          </div>
          <details className="rounded-xl border border-border px-3 py-2 text-sm">
            <summary className="cursor-pointer text-xs text-muted-foreground">依頼文を見る</summary>
            <Textarea id="ai-prompt" readOnly value={req.prompt} rows={12} className="mt-2 font-mono text-xs" data-testid="ai-prompt" />
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. claude.ai に貼って送る</CardTitle>
          <CardDescription>新しいチャットを開き、コピーした依頼文を貼り付けて送信します。</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary">
            <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">
              claude.ai を開く <ExternalLink className="h-4 w-4" />
            </a>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. 答えを貼り戻す</CardTitle>
          <CardDescription>返ってきた答え（```json から始まる部分）の右上のコピーボタンでコピーして、ここに貼り付けます。形が合っていれば、そのまま続きの処理に進みます。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <AnswerForm requestId={req.id} />
          <form action={cancelAiRequestAction}>
            <input type="hidden" name="requestId" value={req.id} />
            <Button type="submit" variant="ghost" size="sm">やめる</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

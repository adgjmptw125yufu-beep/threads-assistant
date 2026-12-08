import { requireUser } from "@/lib/auth/session";
import { ConceptForm } from "@/components/app/concept-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function ConceptPage() {
  const user = await requireUser();
  const onboarding = !user.concept;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-xl font-bold">発信コンセプト</h1>
        <p className="text-sm text-muted-foreground">
          投稿案の作成と競合分析の「自分なら」は、ここに書いた内容をもとにAIが考えます。
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{onboarding ? "はじめに、あなたの発信を教えてください" : "コンセプトを編集"}</CardTitle>
          <CardDescription>あとから設定画面でいつでも変えられます。</CardDescription>
        </CardHeader>
        <CardContent>
          <ConceptForm initial={user.concept} onboarding={onboarding} />
        </CardContent>
      </Card>
    </div>
  );
}

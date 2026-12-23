import { requireUser } from "@/lib/auth/session";
import { ConceptForm } from "@/components/app/concept-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function ConceptPage() {
  const user = await requireUser();
  const onboarding = !user.concept;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-xl font-bold">アカウント設計（投稿コンセプト）</h1>
        <p className="text-sm text-muted-foreground">
          誰に・何を・どんな人が・どんな言葉で届け、最後にどこへ案内するか。ここで決めた内容に沿って、AIが投稿を書きます。
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{onboarding ? "はじめに、アカウントの設計図を作りましょう" : "設計を編集"}</CardTitle>
          <CardDescription>あとからいつでも変えられます。変えた内容は、次に作る投稿から反映されます。</CardDescription>
        </CardHeader>
        <CardContent>
          <ConceptForm initial={user.concept} onboarding={onboarding} />
        </CardContent>
      </Card>
    </div>
  );
}

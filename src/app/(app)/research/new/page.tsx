import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResearchForm } from "@/components/app/research-forms";

export default async function NewResearchPage() {
  const user = await requireUser();
  return (
    <div className="space-y-5">
      <div>
        <Link href="/research" className="text-sm text-coral hover:underline">
          ← 競合分析の一覧
        </Link>
        <h1 className="mt-1 text-xl font-bold">新しく調べる</h1>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>調査の設定</CardTitle>
            <CardDescription>調べた日は、今日の日付で自動で入ります</CardDescription>
          </CardHeader>
          <CardContent>
            <ResearchForm />
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>進め方</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <ol className="list-decimal space-y-1 pl-5">
              <li>Threadsのアプリでキーワードを検索し、競合を5アカウント以上見つける</li>
              <li>アカウントごとに「反応が取れている投稿」を1件以上選び、URL・本文・いいね数・返信数を入力</li>
              <li>投稿ごとに分析する{user.assistMode === "quick" ? "（AIが下書きし、あなたが直す）" : "（学習モード: まず自分で書く）"}</li>
              <li>横断比較（共通点・違い・借りる型・空いているところ）を確定して、書き出す</li>
            </ol>
            <p className="text-xs text-muted-foreground">
              いまは手入力モードです。Metaの審査でキーワード検索が承認されたら、候補アカウントを自動で集められるようになります（M5）。
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

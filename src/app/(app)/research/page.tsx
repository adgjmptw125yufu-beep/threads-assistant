import Link from "next/link";
import { Plus } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatTz } from "@/lib/time";
import { researchProgress, type StructureStep } from "@/lib/research/core";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Flash } from "@/components/app/research-ui";

export default async function ResearchListPage({ searchParams }: { searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const list = await prisma.competitorResearch.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { accounts: { include: { posts: { include: { analysis: true } } } }, comparison: { select: { finalizedAt: true } } },
    take: 50,
  });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">競合分析</h1>
          <p className="text-sm text-muted-foreground">競合を5アカウント以上調べて、「借りる型」と「空いているところ」を見つけます。</p>
        </div>
        <Button asChild>
          <Link href="/research/new" data-testid="new-research">
            <Plus className="h-4 w-4" />
            新しく調べる
          </Link>
        </Button>
      </div>
      <Flash msg={sp.msg} error={sp.error} />
      {list.length === 0 ? (
        <Card>
          <CardContent className="space-y-2 p-6 text-sm">
            <p className="font-semibold">まだ競合分析がありません</p>
            <p className="text-muted-foreground">
              「新しく調べる」から、競合の対象と検索キーワードを決めて始めましょう。いまは<strong>手入力モード</strong>です（Threadsのアプリで見つけた投稿のURL・本文・反応の数を入力します）。
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2" data-testid="research-list">
          {list.map((r) => {
            const p = researchProgress(
              r.accounts.map((a) => ({
                username: a.username,
                posts: a.posts.map((x) => ({
                  analysis: x.analysis ? { ...x.analysis, structure: x.analysis.structure as unknown as StructureStep[] } : null,
                })),
              })),
            );
            return (
              <li key={r.id}>
                <Link href={`/research/${r.id}`} className="block rounded-2xl border border-border bg-white p-4 hover:bg-muted/40">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{formatTz(r.researchedOn, user.timezone, "yyyy/MM/dd")} に調査</span>
                    <Badge variant="muted">{r.mode === "api" ? "API" : "手入力"}</Badge>
                    {r.comparison?.finalizedAt ? <Badge variant="success">横断比較 確定</Badge> : p.canCompare ? <Badge variant="sky">横断比較へ進めます</Badge> : null}
                  </div>
                  <p className="mt-1 font-semibold">{r.targetDesc}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    アカウント {p.accountsWithPosts}/5 ・ 分析 {p.analyzed}/{p.posts}件 ・ キーワード: {r.keywords.join("、")}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

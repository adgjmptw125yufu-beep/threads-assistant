import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { PATTERN_KEYS } from "@/lib/patterns";
import { formatTz } from "@/lib/time";
import { HumanizePanel, type HumanizeParams } from "@/components/app/humanize-panel";
import { DraftCard } from "@/components/app/draft-card";

export const maxDuration = 120;

export default async function BatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string } & HumanizeParams> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const { error } = sp;
  const drafts = await prisma.postDraft.findMany({ where: { userId: user.id, batchId: id }, include: { schedule: true } });
  if (!drafts.length) notFound();
  drafts.sort((a, b) => PATTERN_KEYS.indexOf(a.pattern) - PATTERN_KEYS.indexOf(b.pattern));
  const input = (drafts[0].input ?? {}) as { concern?: string; message?: string };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href="/drafts" className="text-sm text-coral hover:underline">← 投稿案の一覧</Link>
        <h1 className="text-xl font-bold">テーマ「{drafts[0].theme}」の5パターン</h1>
        <p className="text-sm text-muted-foreground">
          {formatTz(drafts[0].createdAt, user.timezone)} に作成
          {input.message && ` ・ 伝えたいこと: ${input.message}`}
        </p>
      </div>
      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-danger" role="alert">{error}</p>}
      <p className="text-sm text-muted-foreground">同じテーマでも、パターンごとに「太くする要素」が違います。気に入った案を選んで、編集・予約してください。</p>
      <HumanizePanel batchId={id} back={`/drafts/batch/${id}`} drafts={drafts} result={sp} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {drafts.map((d) => <DraftCard key={d.id} draft={d} back={`/drafts/batch/${id}`} />)}
      </div>
    </div>
  );
}

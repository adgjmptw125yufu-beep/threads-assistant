import { planLabel } from "@/lib/drafts/week";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getCheckContext } from "@/lib/drafts/service";
import { recommendSlots } from "@/lib/publishing/recommend";
import { getPattern } from "@/lib/patterns";
import { formatTz } from "@/lib/time";
import { errorKindLabel, type ThreadsErrorKind } from "@/lib/threads/errors";
import { OfferPill, PatternPill } from "@/components/pattern-pill";
import { isOfferDraft } from "@/lib/checks";
import { AimNote, draftAim } from "@/components/app/aim-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DraftEditor } from "@/components/app/draft-editor";
import { DraftStatusBadge, ScheduleStatusBadge } from "@/components/app/status-badge";
import { cancelScheduleAction } from "@/server/draft-actions";

export const maxDuration = 120;

export default async function DraftPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ rewrite?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp0 = await searchParams;
  const draft = await prisma.postDraft.findFirst({ where: { id, userId: user.id }, include: { schedule: true } });
  if (!draft) notFound();
  // コピー＆貼り付けモードで戻ってきた書き直し（本人の依頼のものだけ）
  const rewriteReq = sp0.rewrite ? await prisma.aiRequest.findFirst({ where: { id: sp0.rewrite, userId: user.id, task: "post-rewrite", status: "done" } }) : null;
  const pendingRewrite = (rewriteReq?.output as { body: string; continuation: string[]; ctaText: string; changeNote: string } | null) ?? null;
  const p = getPattern(draft.pattern);
  const tz = user.timezone;
  const now = new Date();
  const sp = draft.schedule && draft.schedule.status !== "canceled" ? draft.schedule : null;
  const offer = isOfferDraft(draft);
  const backHref = draft.planDay != null ? `/drafts/week/${draft.batchId}` : draft.batchId ? `/drafts/batch/${draft.batchId}` : "/drafts";
  const backLabel = draft.planDay != null ? "← 1週間分の一覧に戻る" : "← 5パターンの一覧に戻る";
  const editable = draft.status !== "published" && draft.status !== "scheduled" && sp?.status !== "publishing";

  const header = (
    <div className="space-y-2">
      <Link href={backHref} className="text-sm text-coral hover:underline">
        {backLabel}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        {offer && <OfferPill />}
        <PatternPill pattern={p.key} />
        {draft.planDay != null && <Badge>{planLabel(draft)}</Badge>}
        {!offer && <Badge>太くする要素: {p.thick.join("・")}</Badge>}
        <DraftStatusBadge status={draft.status} />
      </div>
      <h1 className="text-xl font-bold">投稿案を編集</h1>
      <p className="text-sm text-muted-foreground">
        テーマ: {draft.theme} ・ {offer ? "案件に直接誘導する投稿です（最後に、どこから・どう申し込むかを書きます）" : p.principle}
      </p>
      <AimNote aim={draftAim(draft)} />
      {draft.emphasisNote && <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">{draft.emphasisNote}</p>}
    </div>
  );

  if (!editable) {
    return (
      <div className="space-y-5">
        {header}
        {sp && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white p-4 text-sm">
            <ScheduleStatusBadge status={sp.status} />
            <span>
              {sp.status === "published" && sp.publishedAt ? `${formatTz(sp.publishedAt, tz)} に公開しました` : `${formatTz(sp.runAt, tz)} に公開予定`}
            </span>
            {sp.status === "scheduled" && (
              <form action={cancelScheduleAction}>
                <input type="hidden" name="scheduleId" value={sp.id} />
                <input type="hidden" name="back" value={`/drafts/${draft.id}`} />
                <Button size="sm" variant="outline" type="submit">予約を取り消して編集する</Button>
              </form>
            )}
          </div>
        )}
        <div className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{draft.body}</p>
          {draft.continuation.map((c, i) => (
            <p key={i} className="whitespace-pre-wrap border-l-2 border-sky pl-3 text-sm leading-relaxed text-muted-foreground">{c}</p>
          ))}
        </div>
      </div>
    );
  }

  const [checkContext, slots] = await Promise.all([getCheckContext(user.id), recommendSlots(user.id, now)]);
  // 自分自身の過去投稿と比べないよう、この案のフックは除く
  checkContext.recentHooks = checkContext.recentHooks.filter((h) => h !== draft.hook);
  const toLocal = (d: Date) => formatTz(d, tz, "yyyy-MM-dd'T'HH:mm");
  const slotList = slots.map((s) => ({ label: s.label, value: toLocal(s.at), reason: s.reason }));
  // 1週間分のプランで提案した日時がまだ先なら、それを最初の候補にする
  const planned = draft.plannedAt && draft.plannedAt.getTime() > now.getTime() + 2 * 60_000 ? toLocal(draft.plannedAt) : null;
  if (planned) slotList.unshift({ label: `プランの日時（${formatTz(draft.plannedAt!, tz, "M/d HH:mm")}）`, value: planned, reason: "1週間分のプランで提案した日時です" });

  return (
    <div className="space-y-5">
      {header}
      {sp?.status === "failed" && (
        <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-danger" role="alert">
          前回の公開に失敗しました（{errorKindLabel((sp.errorKind ?? "transient") as ThreadsErrorKind)}）。直してから、もう一度予約してください。
        </p>
      )}
      <DraftEditor
        draftId={draft.id}
        pattern={p.key}
        body={draft.body}
        continuation={draft.continuation}
        ctaType={draft.ctaType}
        ctaStrength={draft.ctaStrength}
        ctaText={draft.ctaText}
        isMadeWithAi={draft.isMadeWithAi}
        checkContext={checkContext}
        slots={slotList}
        defaultRunAt={slotList[0]?.value ?? toLocal(new Date(now.getTime() + 3600_000))}
        minRunAt={toLocal(new Date(now.getTime() + 2 * 60_000))}
        timezone={tz}
        pendingRewrite={pendingRewrite}
        key={rewriteReq?.id ?? "editor"}
      />
    </div>
  );
}

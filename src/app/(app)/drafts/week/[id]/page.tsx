import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getPattern, PATTERN_KEYS } from "@/lib/patterns";
import { isOfferDraft } from "@/lib/checks";
import { planLabel } from "@/lib/drafts/week";
import { formatTz } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { HumanizePanel, type HumanizeParams } from "@/components/app/humanize-panel";
import { DraftCard } from "@/components/app/draft-card";
import { scheduleWeekAction } from "@/server/draft-actions";
import { CalendarCheck } from "lucide-react";

export const maxDuration = 120;

export default async function WeekPlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; scheduled?: string; skipped?: string } & HumanizeParams>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const drafts = await prisma.postDraft.findMany({ where: { userId: user.id, batchId: id, planDay: { not: null } }, include: { schedule: true }, orderBy: [{ planDay: "asc" }, { plannedAt: "asc" }] });
  if (!drafts.length) notFound();
  const tz = user.timezone;
  const input = (drafts[0].input ?? {}) as { weekTheme?: string; offer?: string };
  const offers = drafts.filter(isOfferDraft);
  const patternCount = PATTERN_KEYS.map((k) => ({ k, n: drafts.filter((d) => !isOfferDraft(d) && d.pattern === k).length }));
  const unscheduled = drafts.filter((d) => d.status === "draft" || d.status === "approved" || d.status === "failed").length;
  const first = drafts[0].plannedAt;
  const last = drafts[drafts.length - 1].plannedAt;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href="/drafts" className="text-sm text-coral hover:underline">← 投稿案の一覧</Link>
        <h1 className="text-xl font-bold">1週間分の投稿{first && last ? `（${formatTz(first, tz, "M/d")}〜${formatTz(last, tz, "M/d")}）` : ""}</h1>
        {input.weekTheme && <p className="text-sm text-muted-foreground">今週の流れ: {input.weekTheme}</p>}
      </div>

      {sp.error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-danger" role="alert">{sp.error}</p>}
      {sp.scheduled != null && (
        <div className="rounded-xl border border-border bg-white px-4 py-3 text-sm" role="status" data-testid="week-scheduled">
          <p>{Number(sp.scheduled)}件を予約しました。</p>
          {sp.skipped && <p className="mt-1 text-muted-foreground">予約しなかった投稿: {sp.skipped}</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-white p-4 text-sm" data-testid="week-summary">
        <p>
          全{drafts.length}件<span className="text-muted-foreground"> ・ </span>案件への誘導 <strong>{offers.length}件</strong>
          <span className="text-muted-foreground"> ・ </span>
          {patternCount.map(({ k, n }, i) => (
            <span key={k}>
              {i > 0 && "・"}
              {getPattern(k).label} {n}
            </span>
          ))}
        </p>
        {unscheduled > 0 && (
          <form action={scheduleWeekAction}>
            <input type="hidden" name="batchId" value={id} />
            <Button type="submit" size="sm" data-testid="schedule-week">
              <CalendarCheck className="h-4 w-4" />提案どおりにまとめて予約する
            </Button>
          </form>
        )}
      </div>
      <HumanizePanel batchId={id} back={`/drafts/week/${id}`} drafts={drafts} result={sp} />
      <p className="text-sm text-muted-foreground">
        内容を確かめて、直したい投稿は「編集・予約する」から直してください。チェックで問題が見つかった投稿は、まとめて予約のときに飛ばします。
      </p>

      <ol className="space-y-4">
        {drafts.map((d) => {
          return (
            <li key={d.id} className="space-y-2" data-testid="week-day" data-day={d.planDay}>
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="font-semibold">{planLabel(d)}{d.plannedAt && ` ・ ${formatTz(d.plannedAt, tz, "M/d（E） HH:mm")}`}</h2>
                <span className="text-sm text-muted-foreground">{d.theme}</span>
              </div>
              <DraftCard draft={d} back={`/drafts/week/${id}`} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

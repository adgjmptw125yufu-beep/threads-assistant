import type { PostDraft, Prisma, ScheduledPost } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runAiTask } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { HumanizeOutputSchema } from "@/lib/ai/schemas";
import { consumeAiQuota } from "@/lib/ai/usage";
import { isOfferDraft, runChecks } from "@/lib/checks";
import { findAiStyle } from "@/lib/checks/ai-style";
import { firstLine, normalizeParts } from "@/lib/checks/text";
import { conceptToPrompt, samplePostsToPrompt } from "@/lib/concept";
import { getPattern } from "@/lib/patterns";
import { cancelSchedule, ScheduleError } from "@/lib/publishing/schedule";
import { getCheckContext } from "./service";

/**
 * できている投稿案を、まとめて自然な文に直す。
 * 予約中の投稿は、人が確かめていない文が自動で公開されないよう、予約を外してから書き換える。
 */
type DraftRow = PostDraft & { schedule: ScheduledPost | null };
type TextParts = Pick<PostDraft, "body" | "continuation" | "ctaText">;

/** input に入れておく、直す前の文（「直す前の文に戻す」用） */
interface NaturalBackup {
  before: TextParts;
  after: TextParts;
}

export function canHumanize(d: DraftRow): boolean {
  if (d.status === "published" || d.schedule?.status === "publishing" || d.schedule?.status === "published") return false;
  // 途中まで公開された投稿は、続きの文が合わなくなるので直さない
  return !(Array.isArray(d.schedule?.mediaIds) && d.schedule.mediaIds.length > 0);
}

const backupOf = (d: PostDraft) => (d.input as { natural?: NaturalBackup } | null)?.natural;
const sameText = (a: TextParts, b: TextParts) => a.body === b.body && a.ctaText === b.ctaText && a.continuation.join("\0") === b.continuation.join("\0");
const textOf = (d: TextParts): TextParts => ({ body: d.body, continuation: d.continuation, ctaText: d.ctaText });

/** 直したあと、自分で書き換えていない投稿だけ元に戻せる */
export function canRevertNatural(d: DraftRow): boolean {
  const b = backupOf(d);
  return !!b && canHumanize(d) && d.status !== "scheduled" && sameText(d, b.after);
}

export interface HumanizeResult {
  changed: number;
  /** 予約を外した件数 */
  unscheduled: number;
}

export async function humanizeBatch(userId: string, batchId: string): Promise<HumanizeResult> {
  const concept = await prisma.conceptProfile.findUnique({ where: { userId } });
  if (!concept) throw new AiError("config", "concept profile is required");
  const all = await prisma.postDraft.findMany({
    where: { userId, batchId },
    include: { schedule: true },
    orderBy: [{ planDay: "asc" }, { plannedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  // 番号は全件での順番。依頼から回答までのあいだに公開された投稿があっても、番号がずれない
  const targets = all.map((d, i) => ({ no: i + 1, d })).filter(({ d }) => canHumanize(d));
  if (!targets.length) throw new Error("直せる投稿がありません（公開済みの投稿は直せません）");
  await consumeAiQuota(userId);

  const out = await runAiTask({
    userId,
    name: "post-humanize",
    schema: HumanizeOutputSchema,
    vars: {
      concept_text: conceptToPrompt(concept),
      sample_posts: samplePostsToPrompt(concept.samplePosts),
      count: targets.length,
      posts: targets.map(({ no, d }) => ({
        no,
        kind: isOfferDraft(d) ? "offer" : "regular",
        pattern: getPattern(d.pattern).label,
        aim: d.aim ?? "",
        body: d.body,
        continuation: d.continuation,
        cta_text: d.ctaText,
        issues: findAiStyle([d.body, ...d.continuation].join("\n\n")),
      })),
    },
    validate: (o) => {
      const missing = targets.filter(({ no }) => !o.posts.some((p) => p.no === no && p.body.trim()));
      if (missing.length) return `次の番号の投稿がないか、本文が空です: ${missing.map((t) => t.no).join(", ")}。${targets.length}件すべてを返してください。`;
      const noCta = targets.find(({ no, d }) => isOfferDraft(d) && !o.posts.find((p) => p.no === no)!.cta_text.trim());
      return noCta ? `${noCta.no}番は案件への誘導の投稿です。どこから・どう申し込むかの文（"cta_text"）を残してください。` : null;
    },
  });

  const ctx = await getCheckContext(userId);
  const result: HumanizeResult = { changed: 0, unscheduled: 0 };
  for (const { no, d } of targets) {
    const p = out.posts.find((x) => x.no === no)!;
    const parts = normalizeParts(p.body.trim(), p.continuation.map((c) => c.trim()).filter(Boolean));
    const after: TextParts = { body: parts.body, continuation: parts.continuation, ctaText: p.cta_text.trim() || d.ctaText };
    if (sameText(d, after)) continue;
    const wasScheduled = d.status === "scheduled" && d.schedule?.status === "scheduled";
    if (wasScheduled) {
      try {
        await cancelSchedule(userId, d.schedule!.id);
      } catch (e) {
        // ちょうど公開が始まった投稿は、そのままにする
        if (e instanceof ScheduleError) continue;
        throw e;
      }
      result.unscheduled++;
    }
    const natural: NaturalBackup = { before: textOf(d), after };
    const checks = runChecks({ pattern: d.pattern, ctaType: d.ctaType, ctaStrength: d.ctaStrength, ...after }, ctx);
    await prisma.postDraft.update({
      where: { id: d.id },
      data: {
        ...after,
        hook: firstLine(after.body),
        status: "draft",
        checks: checks as unknown as Prisma.InputJsonValue,
        input: { ...((d.input as object | null) ?? {}), natural } as unknown as Prisma.InputJsonValue,
        // 自分で選んだ予約の日時を、次の「まとめて予約」でも使う
        ...(wasScheduled && d.planDay != null ? { plannedAt: d.schedule!.runAt } : {}),
      },
    });
    result.changed++;
  }
  return result;
}

/** まとめて直した文を、直す前に戻す */
export async function revertNatural(userId: string, batchId: string): Promise<number> {
  const drafts = await prisma.postDraft.findMany({ where: { userId, batchId }, include: { schedule: true } });
  const ctx = await getCheckContext(userId);
  let n = 0;
  for (const d of drafts.filter(canRevertNatural)) {
    const { natural, ...input } = d.input as unknown as { natural: NaturalBackup };
    const { before } = natural;
    const checks = runChecks({ pattern: d.pattern, ctaType: d.ctaType, ctaStrength: d.ctaStrength, ...before }, ctx);
    await prisma.postDraft.update({
      where: { id: d.id },
      data: { ...before, hook: firstLine(before.body), checks: checks as unknown as Prisma.InputJsonValue, input: input as Prisma.InputJsonValue },
    });
    n++;
  }
  return n;
}

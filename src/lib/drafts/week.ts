import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runAiTask } from "@/lib/ai/client";
import { consumeAiQuota } from "@/lib/ai/usage";
import { AiError } from "@/lib/ai/errors";
import { WeekPlanOutputSchema, type AiDraft, type WeekPlanOutput, type WeekPost } from "@/lib/ai/schemas";
import { conceptToPrompt } from "@/lib/concept";
import { getPattern, PATTERN_KEYS, patternsAsMarkdownTable, type PatternKey } from "@/lib/patterns";
import { runChecks } from "@/lib/checks";
import { aggregate, MIN_POSTS_FOR_VERDICT, WEEKDAYS_JA } from "@/lib/insights/analytics";
import { loadAnalyzedPosts } from "@/lib/insights/data";
import { zonedInputToUtc } from "@/lib/time";
import { MIN_LEAD_MS, ScheduleError, scheduleDraft } from "@/lib/publishing/schedule";
import { getCheckContext, getHandoffContext, getRecentHooks, normalizeAiDraft } from "./service";

/**
 * 1週間分の投稿プラン。7日・1日1投稿。
 * 案件に直接誘導する投稿は1〜2件だけにして、残りは5つの型をすべて使う（誘導1件のときは1つの型を2回）。
 */
export interface WeekInput {
  /** 1日目（ユーザーのタイムゾーンの日付 YYYY-MM-DD） */
  startDate: string;
  /** 毎日の投稿時刻（HH:mm） */
  time: string;
  offerCount: 1 | 2;
  /** 誘導する案件（内容と、どこから申し込むか） */
  offer: string;
  /** 今週とくに扱いたい話題（任意） */
  topics?: string;
}

export const WEEK_DAYS = 7;
export const OFFER_CTA = { type: "offer", strength: "強" } as const;

/** YYYY-MM-DD に日数を足す（タイムゾーンに関係なく暦の上で） */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 7日分の日付と、その日の投稿日時（UTC） */
export function weekDays(input: Pick<WeekInput, "startDate" | "time">, tz: string) {
  return Array.from({ length: WEEK_DAYS }, (_, i) => {
    const date = addDays(input.startDate, i);
    const d = new Date(`${date}T00:00:00Z`);
    const weekday = WEEKDAYS_JA[(d.getUTCDay() + 6) % 7];
    return { day: i + 1, date, label: `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}（${weekday}）`, at: zonedInputToUtc(`${date}T${input.time}`, tz) };
  });
}

/** これまでの成績が一番良い型（エンゲージメント率。率を出せた投稿が3件以上ある型の中から） */
export async function bestPattern(userId: string): Promise<{ pattern: PatternKey; rate: number } | null> {
  const posts = await loadAnalyzedPosts(userId, { since: new Date(Date.now() - 90 * 86_400_000) });
  let best: { pattern: PatternKey; rate: number } | null = null;
  for (const key of PATTERN_KEYS) {
    const agg = aggregate(posts.filter((p) => p.pattern === key));
    if (agg.rated < MIN_POSTS_FOR_VERDICT || agg.engagementRate == null) continue;
    if (!best || agg.engagementRate > best.rate) best = { pattern: key, rate: agg.engagementRate };
  }
  return best;
}

/** AIの出力が「7日・誘導は指定の件数・5つの型をすべて使う」になっているか。問題があればAIへの直してほしい点を返す */
export function checkWeekPlan(out: WeekPlanOutput, offerCount: number): string | null {
  const posts = out.posts;
  if (posts.length !== WEEK_DAYS) return `投稿が${posts.length}件あります。1日1投稿、7件ちょうどにしてください。`;
  const days = posts.map((p) => p.day).sort((a, b) => a - b);
  if (days.some((d, i) => d !== i + 1)) return `"day" は 1〜7 を1回ずつ使ってください（今は ${days.join(", ")}）。`;
  const offers = posts.filter((p) => p.kind === "offer");
  if (offers.length !== offerCount) return `案件に直接誘導する投稿（"kind": "offer"）は${offerCount}件にしてください（今は${offers.length}件）。`;
  if (offers.some((p) => p.day === 1)) return "誘導投稿は1日目に置かないでください。価値を届ける投稿のあとに置きます。";
  const offerDays = offers.map((p) => p.day).sort((a, b) => a - b);
  if (offerDays.length === 2 && offerDays[1] - offerDays[0] < 2) return "2件の誘導投稿は、続けて置かずに間をあけてください。";
  const regularPatterns = new Set(posts.filter((p) => p.kind === "regular").map((p) => p.pattern));
  const missing = PATTERN_KEYS.filter((k) => !regularPatterns.has(k));
  if (missing.length) return `通常の投稿で、次の型が使われていません: ${missing.map((k) => getPattern(k).label).join("、")}。5つの型をすべて1回以上使ってください。`;
  const empty = posts.find((p) => !p.body.trim());
  if (empty) return `${empty.day}日目の本文が空です。`;
  const noCta = offers.find((p) => !p.cta_text.trim());
  if (noCta) return `${noCta.day}日目の誘導投稿に、どこから・どう申し込むかの文（"cta_text"）がありません。`;
  return null;
}

/** 1件の投稿を、アプリの形にそろえる（通常は型のCTA、誘導は「案件への誘導（強）」） */
export function normalizeWeekPost(p: WeekPost): AiDraft & { ctaType: string; ctaStrength: string } {
  const base = normalizeAiDraft({
    pattern: p.pattern,
    hook: p.hook,
    body: p.body,
    continuation: p.continuation,
    cta: { type: "follow", strength: "中", text: p.cta_text },
    emphasis_note: p.emphasis_note,
    aim: p.aim,
  });
  return p.kind === "offer"
    ? { ...base, ctaType: OFFER_CTA.type, ctaStrength: OFFER_CTA.strength }
    : { ...base, ctaType: base.cta.type, ctaStrength: base.cta.strength };
}

/** 1週間分の投稿プランを作って保存し、batchId を返す */
export async function generateWeekPlan(userId: string, input: WeekInput): Promise<string> {
  const concept = await prisma.conceptProfile.findUnique({ where: { userId } });
  if (!concept) throw new AiError("config", "concept profile is required");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const days = weekDays(input, user.timezone);
  const [handoff, recentHooks, best] = await Promise.all([getHandoffContext(userId), getRecentHooks(userId), bestPattern(userId)]);
  const regularCount = WEEK_DAYS - input.offerCount;
  await consumeAiQuota(userId);

  const out = await runAiTask({
    userId,
    name: "week-plan",
    schema: WeekPlanOutputSchema,
    vars: {
      concept: {
        target: concept.target,
        who: `${concept.what}を発信する人（強み・実績: ${concept.strengths}）`,
        tone: concept.tone,
        ng_words: concept.ngWords.length ? concept.ngWords.join("、") : "なし",
      },
      concept_text: conceptToPrompt(concept),
      target_short: concept.target,
      start_label: days[0].label,
      days: days.map((d) => `- ${d.day}日目: ${d.label} ${input.time}`),
      offer_count: input.offerCount,
      regular_count: regularCount,
      extra_rule:
        regularCount > PATTERN_KEYS.length
          ? `通常の投稿は${regularCount}件なので、どれか1つの型を2回使う。${best ? `2回使う型は、これまでの成績が一番良い「${getPattern(best.pattern).label}」にする` : "2回使う型は、テーマに合うものを選ぶ"}`
          : `通常の投稿は${regularCount}件なので、5つの型を1回ずつ使う`,
      best_pattern: best?.pattern,
      offer: input.offer,
      topics: input.topics,
      patterns_table: patternsAsMarkdownTable(),
      borrow: handoff.borrow ?? "まだ競合分析がありません",
      gaps: handoff.gaps.length ? handoff.gaps : ["まだ競合分析がありません"],
      recent_hooks: recentHooks.length ? recentHooks.map((h) => `- ${h}`) : ["まだ投稿がありません"],
      latest_improvements: handoff.improvements.length ? handoff.improvements.map((i) => `- ${i}`) : ["まだ改善レポートがありません"],
    },
    validate: (o) => checkWeekPlan(o, input.offerCount),
  });

  const ctx = await getCheckContext(userId);
  const batchId = randomUUID();
  const byDay = [...out.posts].sort((a, b) => a.day - b.day);
  await prisma.$transaction(
    byDay.map((p) => {
      const d = normalizeWeekPost(p);
      const checks = runChecks(
        { pattern: d.pattern, body: d.body, continuation: d.continuation, ctaType: d.ctaType, ctaStrength: d.ctaStrength, ctaText: d.cta.text },
        ctx,
      );
      return prisma.postDraft.create({
        data: {
          userId,
          batchId,
          planDay: p.day,
          plannedAt: days[p.day - 1].at,
          theme: p.theme.trim() || out.week_theme,
          input: { kind: "week", ...input, weekTheme: out.week_theme, aim: p.aim } as unknown as Prisma.InputJsonValue,
          sourceResearchId: handoff.researchId,
          pattern: d.pattern,
          hook: d.hook,
          body: d.body,
          continuation: d.continuation,
          ctaType: d.ctaType,
          ctaStrength: d.ctaStrength,
          ctaText: d.cta.text,
          emphasisNote: d.emphasis_note,
          aim: d.aim.trim() || null,
          checks: checks as unknown as Prisma.InputJsonValue,
        },
      });
    }),
  );
  return batchId;
}

export interface WeekScheduleResult {
  scheduled: number;
  skipped: { day: number; reason: string }[];
}

/** プランの投稿を、提案した日時でまとめて予約する（予約済み・公開済み・時刻を過ぎたもの・チェックで問題があるものは飛ばす） */
export async function scheduleWeekPlan(userId: string, batchId: string, now = new Date()): Promise<WeekScheduleResult> {
  const drafts = await prisma.postDraft.findMany({
    where: { userId, batchId, planDay: { not: null } },
    include: { schedule: true },
    orderBy: { planDay: "asc" },
  });
  if (!drafts.length) throw new ScheduleError("投稿プランが見つかりません");
  const result: WeekScheduleResult = { scheduled: 0, skipped: [] };
  for (const d of drafts) {
    const day = d.planDay!;
    if (d.status === "published") continue;
    if (d.status === "scheduled") continue;
    if (!d.plannedAt || d.plannedAt.getTime() < now.getTime() + MIN_LEAD_MS) {
      result.skipped.push({ day, reason: "提案した日時を過ぎています。編集画面で日時を選んで予約してください" });
      continue;
    }
    try {
      await scheduleDraft(userId, d.id, d.plannedAt, now);
      result.scheduled++;
    } catch (e) {
      if (!(e instanceof ScheduleError)) throw e;
      result.skipped.push({ day, reason: e.message });
      // 連携が切れているなら、残りも同じ理由で予約できない
      if (/連携/.test(e.message)) break;
    }
  }
  return result;
}

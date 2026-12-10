import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runAiTask } from "@/lib/ai/client";
import { ReportOutputSchema, type ReportOutput } from "@/lib/ai/schemas";
import { consumeAiQuota } from "@/lib/ai/usage";
import { conceptToPrompt } from "@/lib/concept";
import { getHandoffContext } from "@/lib/drafts/service";
import { getPattern } from "@/lib/patterns";
import { firstLine } from "@/lib/checks/text";
import { engagementRate, replyRate, spreadRate } from "@/lib/metrics";
import { notify } from "@/lib/notify";
import { aiProvider } from "@/lib/ai/provider";
import { aggregate, type Agg, bestSlots, GOAL_LABEL, type AnalyzedPost, hookAnalysis, inRange, patternBreakdown, periodOverview, slotLabel, timingHeatmap } from "./analytics";
import { loadAnalyzedPosts, loadDaily } from "./data";

/**
 * 改善レポート（仕様 7.4・8.4）。
 * 数字はすべてアプリ側で計算して JSON で渡し、AIには計算させない。渡した数字は metricsInput に保存する（あとで確かめられるように）。
 */
export const MIN_POSTS_FOR_CONFIDENCE = 10;
const r4 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10000) / 10000);
const r1 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10);

export interface ReportPeriod {
  start: Date;
  end: Date;
}

/** ユーザーのタイムゾーンで「今日の0時」までの直近 days 日 */
export function lastDays(now: Date, tz: string, days: number): ReportPeriod {
  const end = fromZonedTime(`${formatInTimeZone(now, tz, "yyyy-MM-dd")}T00:00:00`, tz);
  return { start: new Date(end.getTime() - days * 86_400_000), end };
}

export async function buildMetricsSummary(userId: string, period: ReportPeriod, tz: string) {
  const since = new Date(period.start.getTime() - 120 * 86_400_000);
  const posts = await loadAnalyzedPosts(userId, { since });
  const daily = await loadDaily(userId, { since });
  const current = inRange(posts, period.start, period.end);
  const ov = periodOverview(posts, daily, period.start, period.end, tz);
  const patterns = patternBreakdown(current, daily, tz);
  const hooks = hookAnalysis(current, 3);
  const heat = timingHeatmap(inRange(posts, new Date(period.end.getTime() - 90 * 86_400_000), period.end), tz);
  const agg = aggregate(current);
  const postRow = (p: AnalyzedPost & { fromResearch?: boolean; fromReport?: boolean }) => ({
    post_id: p.id,
    pattern: p.pattern ? getPattern(p.pattern).label : "未分類",
    hook: firstLine(p.text).slice(0, 60),
    posted_at: formatInTimeZone(p.postedAt, tz, "M/d HH:mm"),
    made_from: [p.fromResearch ? "競合分析" : null, p.fromReport ? "改善レポート" : null].filter(Boolean),
    views: p.m?.views ?? 0,
    engagementRate: p.m ? r4(engagementRate(p.m)) : null,
    replyRate: p.m ? r4(replyRate(p.m)) : null,
    spreadRate: p.m ? r4(spreadRate(p.m)) : null,
  });

  return {
    period: { start: formatInTimeZone(period.start, tz, "yyyy-MM-dd"), end: formatInTimeZone(new Date(period.end.getTime() - 1), tz, "yyyy-MM-dd"), timezone: tz },
    sample: {
      posts: agg.posts,
      rated_posts: agg.rated,
      // 投稿数10件未満、または表示回数100以上の投稿が5件未満なら、言い切らず「仮説」とする
      tentative: agg.posts < MIN_POSTS_FOR_CONFIDENCE || agg.rated < 5,
      note: "率は表示回数100以上の投稿だけで計算。views と shares は公式で「開発中の指標」",
    },
    overview: {
      posts: ov.current.posts,
      avgViews: r1(ov.current.avgViews),
      engagementRate: r4(ov.current.engagementRate),
      replyRate: r4(ov.current.replyRate),
      spreadRate: r4(ov.current.spreadRate),
      followerGrowth: ov.current.followerGrowth,
      followers: ov.current.followersEnd,
      previous: {
        posts: ov.previous.posts,
        avgViews: r1(ov.previous.avgViews),
        engagementRate: r4(ov.previous.engagementRate),
        replyRate: r4(ov.previous.replyRate),
        followerGrowth: ov.previous.followerGrowth,
      },
    },
    patterns: patterns.map((p) => ({
      pattern: p.pattern,
      label: getPattern(p.pattern).label,
      posts: p.posts,
      rated_posts: p.rated,
      avgViews: r1(p.avgViews),
      engagementRate: r4(p.engagementRate),
      replyRate: r4(p.replyRate),
      spreadRate: r4(p.spreadRate),
      followerDeltaOnPostDay: r1(p.followerDelta),
      goal: p.goals.map((g) => ({ metric: GOAL_LABEL[g.metric], value: r4(g.value), overall: r4(g.overall), verdict: g.verdict })),
    })),
    unclassified_posts: current.filter((p) => !p.pattern).length,
    top_posts: hooks.top.map(postRow),
    bottom_posts: hooks.bottom.map(postRow),
    hooks: {
      top: { avgLength: r1(hooks.topStats.avgLength), question: r4(hooks.topStats.question), number: r4(hooks.topStats.number), scene: r4(hooks.topStats.scene) },
      bottom: { avgLength: r1(hooks.bottomStats.avgLength), question: r4(hooks.bottomStats.question), number: r4(hooks.bottomStats.number), scene: r4(hooks.bottomStats.scene) },
    },
    timing: { best_slots: bestSlots(heat, 3).map((c) => `${slotLabel(c)}（${(c.rate! * 100).toFixed(1)}%・${c.count}件）`) },
    all_posts: current.slice(0, 40).map(postRow),
    handoff_results: handoffResults(current),
  };
}

const aggRow = (a: Agg) => ({ posts: a.posts, rated_posts: a.rated, avgViews: r1(a.avgViews), engagementRate: r4(a.engagementRate), replyRate: r4(a.replyRate) });

/**
 * ループの成果（仕様 7.4 の5）: 競合分析の「借りる型」を渡して作った投稿・改善レポートから作った投稿と、それ以外の投稿を比べる。
 * 数字はアプリ側で計算し、AIには「試した／まだ」と結果の読み取りだけをさせる。
 */
export function handoffResults(posts: (AnalyzedPost & { fromResearch: boolean; fromReport: boolean })[]) {
  return {
    from_research: aggRow(aggregate(posts.filter((p) => p.fromResearch))),
    from_report: aggRow(aggregate(posts.filter((p) => p.fromReport))),
    others: aggRow(aggregate(posts.filter((p) => !p.fromResearch && !p.fromReport))),
  };
}

export type MetricsSummary = Awaited<ReturnType<typeof buildMetricsSummary>>;

const hasNumber = (s: string) => /[0-9０-９]/.test(s);

/** AIの出力の検証（根拠の投稿・数字が付いているか、改善案が3〜5個か） */
export function validateReport(o: ReportOutput, summary: MetricsSummary): string | null {
  const ids = new Set(summary.all_posts.map((p) => p.post_id).concat(summary.top_posts.map((p) => p.post_id), summary.bottom_posts.map((p) => p.post_id)));
  if (o.improvements.length < 3 || o.improvements.length > 5) return `改善案は3〜5個にしてください（今は${o.improvements.length}個）。`;
  for (const [i, imp] of o.improvements.entries()) {
    if (!hasNumber(imp.evidence)) return `改善案${i + 1}の evidence に根拠の数字を入れてください。`;
  }
  for (const [name, list] of [["wins", o.wins], ["losses", o.losses]] as const) {
    for (const w of list) {
      if (!ids.has(w.post_id)) return `${name} の post_id「${w.post_id}」はデータにありません。データの post_id を使ってください。`;
      if (!hasNumber(w.evidence)) return `${name} の evidence に数字を入れてください。`;
    }
  }
  if (summary.top_posts.length && (!o.wins.length || !o.losses.length)) return "wins と losses をそれぞれ1つ以上、根拠の投稿付きで書いてください。";
  if (!o.next_week_plan.length) return "来週の投稿計画を入れてください。";
  return null;
}

export class ReportError extends Error {}

export async function generateReport(userId: string, opts: { trigger: "weekly" | "manual"; days?: number; now?: Date }) {
  const now = opts.now ?? new Date();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { concept: true } });
  const period = lastDays(now, user.timezone, opts.days ?? 7);
  const summary = await buildMetricsSummary(userId, period, user.timezone);
  if (summary.sample.posts === 0) throw new ReportError("この期間に投稿がないため、レポートを作れません。期間を長くするか、先に投稿を取り込んでください。");
  const handoff = await getHandoffContext(userId);

  await consumeAiQuota(userId);
  const out = await runAiTask({
    userId,
    name: "improvement-report",
    schema: ReportOutputSchema,
    vars: {
      concept_text: user.concept ? conceptToPrompt(user.concept) : "未設定",
      metrics_summary_json: summary,
      cross_comparison: { borrow: handoff.borrow, gaps: handoff.gaps, handoff_results: summary.handoff_results },
    },
    validate: (o) => validateReport(o, summary),
  });

  // データが少ないときは、AIが「根拠あり」と書いても「仮説」にそろえる
  const improvements = out.improvements.map((i) => ({ ...i, confidence: summary.sample.tentative ? ("仮説" as const) : i.confidence }));
  // 「借りる型」を試したかどうかは、AIの判断ではなく実際の投稿で決める
  const triedBorrow = summary.handoff_results.from_research.posts > 0;
  const borrowGapReview = out.borrow_gap_review.map((b) => (b.kind === "借りる型" ? { ...b, status: triedBorrow ? ("試行済み" as const) : ("未試行" as const) } : b));
  const postIndex = Object.fromEntries(
    [...summary.all_posts, ...summary.top_posts, ...summary.bottom_posts].map((p) => [p.post_id, { hook: p.hook, pattern: p.pattern, views: p.views, engagementRate: p.engagementRate }]),
  );
  const content = { ...out, improvements, borrow_gap_review: borrowGapReview, handoff_results: summary.handoff_results, posts: postIndex };
  return prisma.improvementReport.create({
    data: {
      userId,
      periodStart: period.start,
      periodEnd: period.end,
      summary: out.summary,
      content: content as unknown as Prisma.InputJsonValue,
      metricsInput: summary as unknown as Prisma.InputJsonValue,
      trigger: opts.trigger,
    },
  });
}

export type ReportContent = ReportOutput & { handoff_results?: MetricsSummary["handoff_results"]; posts: Record<string, { hook: string; pattern: string; views: number; engagementRate: number | null }> };

/** 週1回のレポート（同じ週のものがあれば作らない） */
export async function runWeeklyReports(now = new Date()) {
  const users = await prisma.user.findMany({ where: { account: { isNot: null }, concept: { isNot: null } }, select: { id: true, timezone: true } });
  const result = { users: users.length, created: 0, skipped: 0, failed: 0 };
  for (const u of users) {
    const { start } = lastDays(now, u.timezone, 7);
    const exists = await prisma.improvementReport.findFirst({ where: { userId: u.id, trigger: "weekly", periodStart: start } });
    if (exists) {
      result.skipped++;
      continue;
    }
    // コピー＆貼り付けモードでは自動で作れないので、作るように知らせる（同じ週に1回だけ）
    if (aiProvider() === "manual") {
      const told = await prisma.notification.findFirst({ where: { userId: u.id, kind: "weekly_report", createdAt: { gte: start } } });
      if (told) result.skipped++;
      else {
        await notify(u.id, "weekly_report", "今週の改善レポートを作りましょう（依頼文をコピーして claude.ai に貼るだけです）。", "/reports");
        result.created++;
      }
      continue;
    }
    try {
      const r = await generateReport(u.id, { trigger: "weekly", now });
      await notify(u.id, "weekly_report", "今週の改善レポートができました。", `/reports/${r.id}`);
      result.created++;
    } catch (e) {
      if (e instanceof ReportError) result.skipped++;
      else {
        result.failed++;
        console.error("[weekly-report] failed", e instanceof Error ? e.name : "unknown");
      }
    }
  }
  return result;
}

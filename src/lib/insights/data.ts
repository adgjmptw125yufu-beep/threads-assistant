import { prisma } from "@/lib/db";
import type { AnalyzedPost, DailyRow } from "./analytics";

/** 分析用に、投稿と「いちばん新しい指標」を読み込む */
export async function loadAnalyzedPosts(userId: string, opts: { since?: Date } = {}): Promise<(AnalyzedPost & { patternSource: string | null; patternReason: string | null; fromSchedule: boolean; fromResearch: boolean; fromReport: boolean })[]> {
  const account = await prisma.threadsAccount.findUnique({ where: { userId }, select: { id: true } });
  if (!account) return [];
  const posts = await prisma.ownPost.findMany({
    where: { accountId: account.id, ...(opts.since ? { postedAt: { gte: opts.since } } : {}) },
    orderBy: { postedAt: "desc" },
    include: { metrics: { orderBy: { capturedAt: "desc" }, take: 1 }, draft: { select: { sourceResearchId: true, sourceReportId: true } } },
  });
  return posts.map((p) => {
    const m = p.metrics[0];
    return {
      id: p.id,
      text: p.text ?? "",
      postedAt: p.postedAt,
      pattern: p.pattern,
      permalink: p.permalink,
      patternSource: p.patternSource,
      patternReason: p.patternReason,
      fromSchedule: p.fromSchedule,
      // ループの追跡: 競合分析の「借りる型」・改善レポートの改善案を渡して作った投稿か
      fromResearch: !!p.draft?.sourceResearchId,
      fromReport: !!p.draft?.sourceReportId,
      m: m ? { views: m.views, likes: m.likes, replies: m.replies, reposts: m.reposts, quotes: m.quotes, shares: m.shares } : null,
    };
  });
}

export async function loadDaily(userId: string, opts: { since?: Date } = {}): Promise<(DailyRow & { views: number | null; likes: number | null; replies: number | null })[]> {
  const account = await prisma.threadsAccount.findUnique({ where: { userId }, select: { id: true } });
  if (!account) return [];
  return prisma.accountDailyMetric.findMany({
    where: { accountId: account.id, ...(opts.since ? { date: { gte: opts.since } } : {}) },
    orderBy: { date: "asc" },
    select: { date: true, followersCount: true, views: true, likes: true, replies: true },
  });
}

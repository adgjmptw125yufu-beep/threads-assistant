import { prisma } from "@/lib/db";
import type { AnalyzedPost, DailyRow } from "./analytics";

/** 分析用に、投稿と「いちばん新しい指標」を読み込む */
export async function loadAnalyzedPosts(userId: string, opts: { since?: Date } = {}): Promise<(AnalyzedPost & { patternSource: string | null; patternReason: string | null; fromSchedule: boolean })[]> {
  const account = await prisma.threadsAccount.findUnique({ where: { userId }, select: { id: true } });
  if (!account) return [];
  const posts = await prisma.ownPost.findMany({
    where: { accountId: account.id, ...(opts.since ? { postedAt: { gte: opts.since } } : {}) },
    orderBy: { postedAt: "desc" },
    include: { metrics: { orderBy: { capturedAt: "desc" }, take: 1 } },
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

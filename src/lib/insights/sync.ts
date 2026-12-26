import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { redactSecrets } from "@/lib/crypto";
import { ThreadsApiError, threadsClient, type PostInsights } from "@/lib/threads";
import { getAccessToken, markNeedsReauthIfNeeded, refreshProfile } from "@/lib/threads/tokens";
import { todayInTz } from "@/lib/ai/usage";
import { classifyUnlabeled } from "./classify";

/**
 * 自分の投稿とインサイトの取り込み（仕様 7.1）。
 * - 連携直後: 過去の投稿を取れるだけ取り込む（GET /me/threads を最後のページまで。上限 MAX_PAGES）
 * - 毎日1回: 新しい投稿の取り込み、直近30日の投稿の指標、アカウントの日次指標（フォロワー数を含む）
 * - 公開の1時間後・24時間後・7日後: その時点の指標（checkpoint）を保存
 * 何度実行しても、同じ日・同じ checkpoint の行は増えない。
 */
export const MAX_PAGES = 20;
export const DAILY_WINDOW_DAYS = 30;
/** 指標が1件もない古い投稿を、1回の実行で何件まで取りにいくか（APIの呼び出しすぎを防ぐ） */
export const BACKFILL_LIMIT = 200;

const H = 3_600_000;
/** checkpoint: 予定時刻から、この時間内に取れたものだけ保存する（遅れすぎた数字は比べられないため） */
export const CHECKPOINTS = [
  { key: "h1", after: 1 * H, window: 3 * H },
  { key: "h24", after: 24 * H, window: 12 * H },
  { key: "d7", after: 7 * 24 * H, window: 48 * H },
] as const;

export async function importPosts(userId: string, opts: { full?: boolean } = {}): Promise<{ imported: number; seen: number }> {
  const { token, account } = await getAccessToken(userId);
  const client = threadsClient();
  const since = opts.full || !account.postsImportedAt ? undefined : new Date(account.postsImportedAt.getTime() - 3 * 24 * H);
  let after: string | undefined;
  let imported = 0;
  let seen = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await client.listMyPosts(token, account.threadsUserId, { after, since, limit: 100 });
    for (const p of r.posts) {
      // 他人の投稿の再投稿（REPOST_FACADE）は自分の投稿ではないので取り込まない
      if (p.media_type === "REPOST_FACADE") continue;
      seen++;
      const data = { text: p.text ?? null, permalink: p.permalink ?? null, mediaType: p.media_type, isQuotePost: !!p.is_quote_post };
      try {
        // 同時に2回動いても重複しないよう、まず作成を試し、すでにあれば更新する（パターンは上書きしない）
        await prisma.ownPost.create({ data: { accountId: account.id, mediaId: p.id, postedAt: new Date(p.timestamp), ...data } });
        imported++;
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
        await prisma.ownPost.update({ where: { mediaId: p.id }, data });
      }
    }
    if (!r.after) break;
    after = r.after;
  }
  await prisma.threadsAccount.update({ where: { id: account.id }, data: { postsImportedAt: new Date() } });
  return { imported, seen };
}

async function saveMetric(postId: string, checkpoint: string, m: PostInsights, at: Date) {
  return prisma.ownPostMetric.create({ data: { postId, checkpoint, capturedAt: at, ...m } });
}

/** 直近30日の投稿の指標（1日1行）と、まだ指標のない古い投稿の指標を保存する */
export async function captureDailyPostMetrics(userId: string, now: Date): Promise<number> {
  const { token, account } = await getAccessToken(userId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const dayStart = fromZonedTime(`${formatInTimeZone(now, user.timezone, "yyyy-MM-dd")}T00:00:00`, user.timezone);
  const client = threadsClient();

  const recent = await prisma.ownPost.findMany({
    where: { accountId: account.id, postedAt: { gte: new Date(now.getTime() - DAILY_WINDOW_DAYS * 24 * H), lte: now } },
    include: { metrics: { where: { checkpoint: "daily", capturedAt: { gte: dayStart } }, take: 1 } },
  });
  const backfill = await prisma.ownPost.findMany({
    where: { accountId: account.id, postedAt: { lt: new Date(now.getTime() - DAILY_WINDOW_DAYS * 24 * H) }, metrics: { none: {} } },
    orderBy: { postedAt: "desc" },
    take: BACKFILL_LIMIT,
  });

  let saved = 0;
  for (const p of [...recent.filter((r) => r.metrics.length === 0), ...backfill]) {
    const m = await client.getPostInsights(token, p.mediaId);
    await saveMetric(p.id, "daily", m, now);
    saved++;
  }
  return saved;
}

/** アカウントの日次指標: 今日のフォロワー数と、昨日1日分の合計 */
export async function captureAccountDaily(userId: string, now: Date) {
  const { token, account } = await getAccessToken(userId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const tz = user.timezone;
  const client = threadsClient();
  const today = todayInTz(tz, now);
  const yesterday = new Date(today.getTime() - 24 * H);
  const todayStart = fromZonedTime(`${formatInTimeZone(now, tz, "yyyy-MM-dd")}T00:00:00`, tz);
  const yesterdayStart = new Date(todayStart.getTime() - 24 * H);

  const followersCount = await client.getFollowersCount(token, account.threadsUserId);
  await prisma.accountDailyMetric.upsert({
    where: { accountId_date: { accountId: account.id, date: today } },
    create: { accountId: account.id, date: today, followersCount, capturedAt: now },
    update: { followersCount, capturedAt: now },
  });
  const totals = await client.getUserInsights(token, account.threadsUserId, yesterdayStart, todayStart);
  await prisma.accountDailyMetric.upsert({
    where: { accountId_date: { accountId: account.id, date: yesterday } },
    create: { accountId: account.id, date: yesterday, ...totals, capturedAt: now },
    update: { ...totals },
  });
}

/** 公開の1時間後・24時間後・7日後の指標（期限の来たものだけ。何度呼んでも同じ） */
export async function captureCheckpoints(now: Date, opts: { userId?: string } = {}): Promise<number> {
  const oldest = new Date(now.getTime() - CHECKPOINTS[2].after - CHECKPOINTS[2].window);
  const posts = await prisma.ownPost.findMany({
    where: {
      postedAt: { gte: oldest, lte: new Date(now.getTime() - CHECKPOINTS[0].after) },
      account: { needsReauth: false, ...(opts.userId ? { userId: opts.userId } : {}) },
    },
    include: { metrics: { where: { checkpoint: { in: CHECKPOINTS.map((c) => c.key) } }, select: { checkpoint: true } }, account: { select: { userId: true } } },
  });
  let saved = 0;
  const failedUsers = new Set<string>();
  for (const p of posts) {
    const due = CHECKPOINTS.filter((c) => {
      const age = now.getTime() - p.postedAt.getTime();
      return age >= c.after && age < c.after + c.window && !p.metrics.some((m) => m.checkpoint === c.key);
    });
    if (!due.length || failedUsers.has(p.account.userId)) continue;
    try {
      const { token } = await getAccessToken(p.account.userId);
      const m = await threadsClient().getPostInsights(token, p.mediaId);
      for (const c of due) {
        await saveMetric(p.id, c.key, m, now);
        saved++;
      }
    } catch (e) {
      failedUsers.add(p.account.userId);
      await markNeedsReauthIfNeeded(p.account.userId, e);
    }
  }
  return saved;
}

export interface SyncResult {
  imported: number;
  metrics: number;
  classified: number;
  error?: string;
}

/** 1アカウント分の取り込み（連携直後・毎日・「今すぐ取り込む」ボタン） */
export async function syncAccount(userId: string, now = new Date(), opts: { full?: boolean } = {}): Promise<SyncResult> {
  const result: SyncResult = { imported: 0, metrics: 0, classified: 0 };
  try {
    await refreshProfile(userId);
    result.imported = (await importPosts(userId, opts)).imported;
    result.metrics = await captureDailyPostMetrics(userId, now);
    await captureAccountDaily(userId, now);
    await captureCheckpoints(now, { userId });
    await prisma.threadsAccount.update({ where: { userId }, data: { insightsSyncedAt: now, lastSyncError: null } });
  } catch (e) {
    const message = redactSecrets(e instanceof Error ? e.message : String(e)).slice(0, 300);
    result.error = message;
    await prisma.threadsAccount.updateMany({ where: { userId }, data: { lastSyncError: message } });
    await markNeedsReauthIfNeeded(userId, e);
    if (!(e instanceof ThreadsApiError)) console.error("[insights] sync failed", message);
  }
  // 分類はAIの上限に当たっても取り込みは成功扱い（翌日また続きを分類する）
  result.classified = await classifyUnlabeled(userId).catch(() => 0);
  return result;
}

export interface InsightsJobResult {
  accounts: number;
  imported: number;
  metrics: number;
  classified: number;
  checkpoints: number;
  failed: number;
}

/** ジョブの入口。scope=daily は全アカウントの日次の取り込み、checkpoints は1時間ごとの checkpoint だけ */
export async function runInsightsJob(scope: "daily" | "checkpoints", now = new Date()): Promise<InsightsJobResult> {
  const out: InsightsJobResult = { accounts: 0, imported: 0, metrics: 0, classified: 0, checkpoints: 0, failed: 0 };
  if (scope === "checkpoints") {
    out.checkpoints = await captureCheckpoints(now);
    return out;
  }
  const accounts = await prisma.threadsAccount.findMany({ where: { needsReauth: false }, select: { userId: true } });
  for (const a of accounts) {
    out.accounts++;
    const r = await syncAccount(a.userId, now);
    out.imported += r.imported;
    out.metrics += r.metrics;
    out.classified += r.classified;
    if (r.error) out.failed++;
  }
  return out;
}

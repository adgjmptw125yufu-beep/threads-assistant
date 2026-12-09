/**
 * 競合分析の APIモード（仕様 5.2 の2〜3、3.2、10章）。
 * - キーワードごとに keyword_search を TOP と RECENT の両方で実行し、投稿者ごとにまとめる
 * - 投稿の多い順に profile_lookup で公開プロフィール（フォロワー数・直近7日の合計）を取る
 * - ユーザーが5つ以上選んだら、profile_posts で最近の投稿を取る
 * - 同じリクエストは24時間キャッシュし、上限（検索2,200／24時間、プロフィール1,000／24時間）を節約する
 * - 呼んだ回数を記録し、上限に近づいたら止めて画面で知らせる
 * 他人の投稿の反応数は公式APIで取れないため、いいね数・返信数は従来どおり手入力。
 */
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { threadsClient, ThreadsApiError, type PublicPost, type PublicProfile } from "@/lib/threads";
import { getAccessToken, markNeedsReauthIfNeeded } from "@/lib/threads/tokens";
import { todayInTz } from "@/lib/ai/usage";
import { checkPostUrl, MIN_ACCOUNTS, normalizeUsername, parseThreadsUrl, profileUrl } from "./core";
import { ResearchError } from "./service";

export type QuotaKind = "keyword_search" | "profile_lookup" | "profile_posts";

/** 公式の上限（ユーザーごと・直近24時間） */
export const QUOTA_LIMITS: Record<QuotaKind, number> = { keyword_search: 2200, profile_lookup: 1000, profile_posts: 1000 };
/** 上限の手前で止めるための余裕（ほかの作業や別のアプリの分） */
export const QUOTA_RESERVE: Record<QuotaKind, number> = { keyword_search: 50, profile_lookup: 20, profile_posts: 20 };
export const QUOTA_LABEL: Record<QuotaKind, string> = { keyword_search: "キーワード検索", profile_lookup: "プロフィール取得", profile_posts: "投稿の取得" };

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** 1回で profile_lookup する候補の数（上限の節約） */
export const MAX_LOOKUPS = 15;
const SEARCH_LIMIT = 100;
const RECENT_POSTS_LIMIT = 25;
const DAY = 24 * 60 * 60 * 1000;

export interface QuotaStatus {
  kind: QuotaKind;
  used: number;
  limit: number;
  remaining: number;
  /** 止める目安に近いか */
  low: boolean;
}

export async function quotaStatus(userId: string, now = new Date()): Promise<Record<QuotaKind, QuotaStatus>> {
  const rows = await prisma.apiQuotaLog.groupBy({
    by: ["kind"],
    where: { userId, createdAt: { gt: new Date(now.getTime() - DAY) }, kind: { in: Object.keys(QUOTA_LIMITS) } },
    _sum: { count: true },
  });
  const out = {} as Record<QuotaKind, QuotaStatus>;
  for (const kind of Object.keys(QUOTA_LIMITS) as QuotaKind[]) {
    const used = rows.find((r) => r.kind === kind)?._sum.count ?? 0;
    const limit = QUOTA_LIMITS[kind];
    out[kind] = { kind, used, limit, remaining: Math.max(0, limit - used), low: limit - used <= QUOTA_RESERVE[kind] * 2 };
  }
  return out;
}

/** 必要な回数を使える残りがあるか確かめる。なければ画面に出すメッセージで止める */
export async function ensureQuota(userId: string, kind: QuotaKind, needed: number, now = new Date()) {
  if (needed <= 0) return;
  const q = (await quotaStatus(userId, now))[kind];
  if (q.remaining - QUOTA_RESERVE[kind] < needed) {
    throw new ResearchError(
      `${QUOTA_LABEL[kind]}の上限（24時間で${q.limit}回）に近いため、止めました。残り${q.remaining}回です。時間をおいて再実行するか、手入力モードで続けてください。`,
    );
  }
}

async function recordQuota(userId: string, kind: QuotaKind) {
  await prisma.apiQuotaLog.create({ data: { userId, kind } });
}

function cacheKey(userId: string, endpoint: string, params: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify([userId, endpoint, params])).digest("hex");
}

/**
 * 24時間キャッシュつきの呼び出し。キャッシュにあれば API を呼ばず、上限も使わない。
 * countWhen が false を返した結果は上限に数えない（公式: 0件の検索は数えない）。
 */
async function cached<T>(
  userId: string,
  kind: QuotaKind,
  params: Record<string, unknown>,
  fn: () => Promise<T>,
  opts: { now: Date; countWhen?: (r: T) => boolean },
): Promise<{ value: T; fromCache: boolean }> {
  const key = cacheKey(userId, kind, params);
  const hit = await prisma.apiCache.findUnique({ where: { key } });
  if (hit && hit.expiresAt > opts.now) return { value: hit.payload as unknown as T, fromCache: true };
  const value = await fn();
  if (!opts.countWhen || opts.countWhen(value)) await recordQuota(userId, kind);
  const data = { userId, payload: value as unknown as Prisma.InputJsonValue, expiresAt: new Date(opts.now.getTime() + CACHE_TTL_MS) };
  await prisma.apiCache.upsert({ where: { key }, create: { key, ...data }, update: data });
  return { value, fromCache: false };
}

/** 期限切れのキャッシュを消す（日次ジョブから呼ぶ） */
export async function purgeExpiredCache(now = new Date()): Promise<number> {
  return (await prisma.apiCache.deleteMany({ where: { expiresAt: { lte: now } } })).count;
}

/* ---------- APIモードかどうか ---------- */

export const API_SCOPES = ["threads_keyword_search", "threads_profile_discovery"] as const;

/** 2つの権限を持っているか（APIモードに切り替えられるか） */
export function hasApiScopes(scopes: string[]): boolean {
  return API_SCOPES.every((s) => scopes.includes(s));
}

async function apiContext(userId: string) {
  const { token, account } = await getAccessToken(userId).catch(async (e) => {
    await markNeedsReauthIfNeeded(userId, e);
    throw new ResearchError("Threadsとの連携が切れています。設定画面から再連携してください");
  });
  if (account.fetchMode !== "api") throw new ResearchError("APIモードになっていません。設定画面で取得モードを切り替えてください");
  if (!hasApiScopes(account.scopes)) throw new ResearchError("キーワード検索・プロフィール取得の権限がありません。再連携してください");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  return { token, account, tz: user.timezone };
}

/** APIのエラーを、画面に出すメッセージにする */
async function apiError(userId: string, e: unknown): Promise<ResearchError> {
  if (e instanceof ResearchError) return e;
  if (e instanceof ThreadsApiError) {
    await markNeedsReauthIfNeeded(userId, e);
    if (e.kind === "rate_limit") return new ResearchError("Threads APIの上限に達しました。時間をおいて再実行するか、手入力モードで続けてください。");
    if (e.kind === "token") return new ResearchError("Threadsとの連携が切れています。設定画面から再連携してください");
    if (e.kind === "permission") return new ResearchError("キーワード検索・プロフィール取得の権限がありません（Metaの審査が必要です）。手入力モードで続けられます。");
    return new ResearchError("Threads APIでエラーが起きました。しばらくしてからもう一度お試しください。");
  }
  return new ResearchError("うまくいきませんでした。もう一度お試しください。");
}

type Hit = { id: string; text: string; permalink: string; timestamp: string | null };

function toHit(p: PublicPost): Hit | null {
  if (!p.permalink || !p.text?.trim()) return null;
  if (p.media_type === "REPOST_FACADE" || p.is_reply) return null;
  return { id: p.id, text: p.text, permalink: p.permalink, timestamp: p.timestamp ?? null };
}

/* ---------- 候補を集める ---------- */

export interface CollectSummary {
  queries: number;
  fromCache: number;
  posts: number;
  candidates: number;
  lookedUp: number;
  /** 自分の投稿しか返らなかった（審査前の動き） */
  ownOnly: boolean;
  /** 結果が0件だったキーワード（センシティブな語など） */
  emptyKeywords: string[];
  /** 途中で止まったときの理由 */
  stoppedReason?: string;
}

/**
 * キーワードから候補アカウントを集める。何度呼んでも、同じアカウントは1行にまとまる。
 * 上限で途中で止まっても、それまでに集めた分は保存する。
 */
export async function collectCandidates(userId: string, researchId: string, now = new Date()): Promise<CollectSummary> {
  const research = await prisma.competitorResearch.findFirst({ where: { id: researchId, userId }, include: { accounts: true } });
  if (!research) throw new ResearchError("競合分析が見つかりません");
  if (research.mode !== "api") throw new ResearchError("この競合分析は手入力モードで作られています。APIモードで新しく作ってください");
  if (!research.keywords.length) throw new ResearchError("検索キーワードを1つ以上入れてください");
  const { token, account, tz } = await apiContext(userId);
  const client = threadsClient();
  const summary: CollectSummary = { queries: 0, fromCache: 0, posts: 0, candidates: 0, lookedUp: 0, ownOnly: false, emptyKeywords: [] };

  // 1) キーワード × TOP/RECENT
  const byUser = new Map<string, Map<string, Hit>>();
  let ownHits = 0;
  try {
    const plan = research.keywords.flatMap((q) => (["TOP", "RECENT"] as const).map((searchType) => ({ q, searchType })));
    const uncached = (
      await Promise.all(plan.map(async (p) => ((await prisma.apiCache.findUnique({ where: { key: cacheKey(userId, "keyword_search", { ...p, limit: SEARCH_LIMIT }) } }))?.expiresAt ?? new Date(0)) > now))
    ).filter((c) => !c).length;
    await ensureQuota(userId, "keyword_search", uncached, now);
    const perKeyword = new Map<string, number>();
    for (const p of plan) {
      const r = await cached(userId, "keyword_search", { ...p, limit: SEARCH_LIMIT }, () => client.keywordSearch(token, { ...p, limit: SEARCH_LIMIT }), {
        now,
        countWhen: (res) => res.length > 0,
      });
      summary.queries++;
      if (r.fromCache) summary.fromCache++;
      perKeyword.set(p.q, (perKeyword.get(p.q) ?? 0) + r.value.length);
      for (const post of r.value) {
        const name = normalizeUsername(post.username ?? "");
        const hit = toHit(post);
        if (!name || !hit) continue;
        if (name === account.username.toLowerCase()) {
          ownHits++;
          continue;
        }
        const m = byUser.get(name) ?? new Map<string, Hit>();
        m.set(hit.id, hit);
        byUser.set(name, m);
      }
    }
    summary.emptyKeywords = [...perKeyword].filter(([, n]) => n === 0).map(([q]) => q);
  } catch (e) {
    throw await apiError(userId, e);
  }
  summary.posts = [...byUser.values()].reduce((s, m) => s + m.size, 0);
  summary.ownOnly = byUser.size === 0 && ownHits > 0;

  // 2) 投稿の多い順に、公開プロフィールを取る
  const ranked = [...byUser].sort((a, b) => b[1].size - a[1].size);
  const today = todayInTz(tz, now);
  const existing = new Map(research.accounts.map((a) => [a.username, a]));
  const toLookup = ranked.filter(([name]) => !existing.get(name)?.followerCount).slice(0, MAX_LOOKUPS);
  const profiles = new Map<string, PublicProfile | { error: string }>();
  for (const [name] of toLookup) {
    try {
      await ensureQuota(userId, "profile_lookup", 1, now);
      // 取れなかった結果（フォロワー100人未満・非公開など）も24時間キャッシュして、何度も問い合わせない
      const r = await cached<PublicProfile | { error: string }>(
        userId,
        "profile_lookup",
        { username: name },
        async () => {
          try {
            return await client.profileLookup(token, name);
          } catch (e) {
            if (e instanceof ThreadsApiError && e.kind === "validation") {
              return { error: "プロフィールを取得できませんでした（フォロワー100人未満・非公開など）" };
            }
            throw e;
          }
        },
        { now },
      );
      profiles.set(name, r.value);
      if (!r.fromCache) summary.lookedUp++;
    } catch (e) {
      summary.stoppedReason = (await apiError(userId, e)).message;
      break;
    }
  }

  // 3) 保存（すでにあるアカウントは、選択状態と入力済みの値を残して更新）
  for (const [name, hits] of ranked) {
    const prof = profiles.get(name);
    const ok = prof && !("error" in prof) ? prof : null;
    const searchHits = [...hits.values()].slice(0, 5) as unknown as Prisma.InputJsonValue;
    const profileData = ok
      ? {
          followerCount: ok.follower_count ?? null,
          followerCountCheckedOn: ok.follower_count != null ? today : null,
          biography: ok.biography ?? null,
          weeklyStats: {
            likes: ok.likes_count ?? null,
            replies: ok.replies_count ?? null,
            reposts: ok.reposts_count ?? null,
            quotes: ok.quotes_count ?? null,
            views: ok.views_count ?? null,
            name: ok.name ?? null,
            is_verified: ok.is_verified ?? false,
            checkedOn: today.toISOString().slice(0, 10),
          } as Prisma.InputJsonValue,
          lookupError: null,
        }
      : prof && "error" in prof
        ? { lookupError: prof.error }
        : {};
    const ex = existing.get(name);
    if (ex) {
      await prisma.competitorAccount.update({ where: { id: ex.id }, data: { hitCount: hits.size, searchHits, ...profileData } });
    } else {
      await prisma.competitorAccount.create({
        data: { researchId, username: name, profileUrl: profileUrl(name), hitCount: hits.size, searchHits, selected: false, source: "api", ...profileData },
      });
    }
  }
  summary.candidates = ranked.length;
  await prisma.competitorResearch.update({
    where: { id: researchId },
    data: { candidatesFetchedAt: now, searchSummary: summary as unknown as Prisma.InputJsonValue },
  });
  return summary;
}

/** 候補（まだ選んでいないアカウントを含む）を、投稿の多い順に */
export async function loadCandidates(userId: string, researchId: string) {
  return prisma.competitorAccount.findMany({
    where: { researchId, research: { userId }, source: "api" },
    orderBy: [{ selected: "desc" }, { hitCount: "desc" }, { followerCount: { sort: "desc", nulls: "last" } }],
    include: { _count: { select: { posts: true } } },
  });
}

/**
 * 分析するアカウントを選ぶ（仕様: 5つ以上。5未満では次へ進めない）。
 * 手入力で追加したアカウントも数に入れる。参考投稿を入れたアカウントは、選択を外せない。
 */
export async function selectCandidates(userId: string, researchId: string, accountIds: string[]): Promise<number> {
  const research = await prisma.competitorResearch.findFirst({ where: { id: researchId, userId }, include: { accounts: { include: { _count: { select: { posts: true } } } } } });
  if (!research) throw new ResearchError("競合分析が見つかりません");
  const chosen = new Set(accountIds);
  const apiAccounts = research.accounts.filter((a) => a.source === "api");
  const locked = apiAccounts.filter((a) => a._count.posts > 0 && !chosen.has(a.id));
  if (locked.length) throw new ResearchError(`参考投稿を入れたアカウントは外せません: ${locked.map((a) => `@${a.username}`).join("、")}（外すときは、先に参考投稿を削除してください）`);
  const manual = research.accounts.filter((a) => a.source === "manual").length;
  const total = apiAccounts.filter((a) => chosen.has(a.id)).length + manual;
  if (total < MIN_ACCOUNTS) throw new ResearchError(`分析するアカウントを${MIN_ACCOUNTS}つ以上選んでください（いま${total}つ）`);
  await prisma.$transaction([
    prisma.competitorAccount.updateMany({ where: { researchId, source: "api", id: { in: [...chosen] } }, data: { selected: true } }),
    prisma.competitorAccount.updateMany({ where: { researchId, source: "api", id: { notIn: [...chosen] } }, data: { selected: false } }),
  ]);
  return total;
}

/** 選んだアカウントの最近の投稿を profile_posts で取る（24時間キャッシュ） */
export async function fetchRecentPosts(userId: string, accountId: string, now = new Date()): Promise<number> {
  const acc = await prisma.competitorAccount.findFirst({ where: { id: accountId, research: { userId }, selected: true } });
  if (!acc) throw new ResearchError("アカウントが見つかりません");
  const { token } = await apiContext(userId);
  let posts: PublicPost[];
  try {
    await ensureQuota(userId, "profile_posts", 1, now);
    posts = (await cached(userId, "profile_posts", { username: acc.username, limit: RECENT_POSTS_LIMIT }, () => threadsClient().profilePosts(token, acc.username, { limit: RECENT_POSTS_LIMIT }), { now })).value;
  } catch (e) {
    if (e instanceof ThreadsApiError && e.kind === "validation") {
      await recordQuota(userId, "profile_posts");
      throw new ResearchError(`@${acc.username} の投稿を取得できませんでした（フォロワー100人未満・非公開など）。手入力で追加してください`);
    }
    throw await apiError(userId, e);
  }
  const hits = posts.map(toHit).filter((h): h is Hit => !!h && parseThreadsUrl(h.permalink)?.username === acc.username);
  await prisma.competitorAccount.update({ where: { id: acc.id }, data: { recentPosts: hits as unknown as Prisma.InputJsonValue, recentPostsFetchedAt: now } });
  return hits.length;
}

/** 取った投稿（または検索で見つかった投稿）を、参考投稿にする。反応の数はユーザーが入力する */
export async function pickPost(
  userId: string,
  accountId: string,
  input: { hitId: string; likes: number; replies: number; countsCheckedOn?: string },
): Promise<string> {
  const acc = await prisma.competitorAccount.findFirst({ where: { id: accountId, research: { userId } }, include: { posts: true } });
  if (!acc) throw new ResearchError("アカウントが見つかりません");
  const pool = [...((acc.recentPosts as unknown as Hit[] | null) ?? []), ...((acc.searchHits as unknown as Hit[] | null) ?? [])];
  const hit = pool.find((h) => h.id === input.hitId);
  if (!hit) throw new ResearchError("投稿が見つかりません。もう一度取得してください");
  const url = checkPostUrl(hit.permalink, acc.username);
  if (!url.ok) throw new ResearchError(url.error);
  if (acc.posts.some((p) => p.postUrl === url.url)) throw new ResearchError("この投稿はすでに参考投稿にしています");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const checked = input.countsCheckedOn && /^\d{4}-\d{2}-\d{2}$/.test(input.countsCheckedOn) ? new Date(`${input.countsCheckedOn}T00:00:00Z`) : todayInTz(user.timezone);
  const post = await prisma.competitorPost.create({
    data: {
      accountId: acc.id,
      postUrl: url.url,
      text: hit.text.trim(),
      postedAt: hit.timestamp ? new Date(hit.timestamp.replace(/\+0000$/, "Z")) : null,
      likes: input.likes,
      replies: input.replies,
      countsCheckedOn: checked,
      source: "api",
      isReference: true,
    },
  });
  if (!acc.selected) await prisma.competitorAccount.update({ where: { id: acc.id }, data: { selected: true } });
  return post.id;
}

export type { Hit as PublicHit };

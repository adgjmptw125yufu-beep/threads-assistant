import { env } from "@/lib/env";
import { ThreadsApiError } from "./errors";
import type {
  ContainerStatus,
  CreateContainerInput,
  KeywordSearchOptions,
  LongLivedTokenResponse,
  PostInsights,
  PublicPost,
  ThreadsReply,
  PublicProfile,
  PublishingLimit,
  ShortLivedTokenResponse,
  ThreadsClient,
  ThreadsPost,
  ThreadsProfile,
  UserInsights,
} from "./types";
import { buildMockHistory, mockInsightsFor, type MockHistoryPost } from "./mock-history";
import { mockFindCompetitor, mockProfilePosts, mockSearch } from "./mock-competitors";
import { mockReplies } from "./mock-replies";

/**
 * 開発・E2Eテスト用のモック。Metaアプリがなくても画面とロジックを動かせる。
 * 実際のAPIには一切アクセスしない。
 */
export const MOCK_USER: ThreadsProfile = {
  id: "1000000001",
  username: "demo_seitai",
  name: "デモ整体師",
  threads_profile_picture_url: "",
  threads_biography: "デスクワークの肩こりを、昼休み5分で軽くする整体師。",
  is_verified: false,
};

const SIXTY_DAYS = 60 * 24 * 60 * 60;

/**
 * モックの投稿ストア（同じプロセス内で共有）。
 * 本文に次の目印を入れると、テスト用にエラーを起こせる:
 *   [mock:transient]       公開時に毎回「一時的なエラー」
 *   [mock:transient-once]  公開時に1回だけ「一時的なエラー」
 *   [mock:token]           公開時に「トークン切れ」
 *   [mock:invalid]         コンテナ作成時に「入力エラー」
 *   [mock:in-progress]     コンテナが FINISHED にならない
 * キーワード検索の目印:
 *   NGワード               センシティブな語として空の結果（公式の動き）
 *   [mock:own]             審査前のように、自分の投稿だけが返る
 *   [mock:ratelimit]       上限超えのエラー
 */
interface MockContainer {
  id: string;
  ownerId: string;
  text: string;
  replyToId?: string;
  isMadeWithAi: boolean;
  status: ContainerStatus;
  mediaId?: string;
}

export interface MockPublished {
  mediaId: string;
  containerId: string;
  text: string;
  replyToId?: string;
  isMadeWithAi: boolean;
  publishedAt: Date;
}

interface MockStore {
  seq: number;
  containers: Map<string, MockContainer>;
  published: MockPublished[];
  failedOnce: Set<string>;
  quotaTotal: number;
  /** 過去の投稿（ストアを作った時刻を基準に、60日分） */
  history: MockHistoryPost[];
  anchor: number;
  /** テストで時間を進めるときに使う（未設定なら Date.now()） */
  now?: number;
  /** 競合分析APIの呼び出し回数（テストでキャッシュの効き目を確かめる） */
  calls: { keyword_search: number; profile_lookup: number; profile_posts: number };
  /** Threads側でプロフィールを変えたことにする */
  profile?: Partial<ThreadsProfile>;
}

const g = globalThis as unknown as { __threadsMockStore?: MockStore };

export function mockStore(): MockStore {
  if (!g.__threadsMockStore) {
    const anchor = Date.now();
    g.__threadsMockStore = {
      seq: 1,
      containers: new Map(),
      published: [],
      failedOnce: new Set(),
      quotaTotal: 250,
      history: buildMockHistory(anchor),
      anchor,
      calls: { keyword_search: 0, profile_lookup: 0, profile_posts: 0 },
    };
  }
  return g.__threadsMockStore;
}

export function resetMockStore() {
  g.__threadsMockStore = undefined;
}

function assertToken(token: string) {
  if (!token.startsWith("mock-")) throw new ThreadsApiError("token", "Invalid OAuth access token", 400, 190);
}

export class MockThreadsClient implements ThreadsClient {
  readonly mode = "mock" as const;

  buildAuthorizeUrl(state: string): string {
    // 本物の認可画面の代わりに、そのままコールバックへ戻す
    const url = new URL(env().THREADS_REDIRECT_URI);
    url.searchParams.set("code", "mock-code");
    url.searchParams.set("state", state);
    return url.toString();
  }

  async exchangeCode(code: string): Promise<ShortLivedTokenResponse> {
    if (!code.startsWith("mock-")) {
      throw new ThreadsApiError("validation", "Invalid authorization code", 400, 100);
    }
    return { access_token: `mock-short-${Date.now()}`, user_id: MOCK_USER.id, token_type: "bearer" };
  }

  async exchangeLongLived(shortToken: string): Promise<LongLivedTokenResponse> {
    if (!shortToken.startsWith("mock-short-")) {
      throw new ThreadsApiError("token", "Invalid OAuth access token", 400, 190);
    }
    return { access_token: `mock-long-${Date.now()}`, token_type: "bearer", expires_in: SIXTY_DAYS };
  }

  async refreshLongLived(longToken: string): Promise<LongLivedTokenResponse> {
    if (!longToken.startsWith("mock-long-")) {
      throw new ThreadsApiError("token", "Invalid OAuth access token", 400, 190);
    }
    return { access_token: `mock-long-${Date.now()}`, token_type: "bearer", expires_in: SIXTY_DAYS };
  }

  async getMe(token: string): Promise<ThreadsProfile> {
    if (!token.startsWith("mock-")) {
      throw new ThreadsApiError("token", "Invalid OAuth access token", 400, 190);
    }
    return { ...MOCK_USER, ...mockStore().profile };
  }

  async createTextContainer(token: string, threadsUserId: string, input: CreateContainerInput): Promise<{ id: string }> {
    assertToken(token);
    if (input.text.includes("[mock:invalid]")) {
      throw new ThreadsApiError("validation", "Invalid parameter", 400, 100);
    }
    const store = mockStore();
    if (input.replyToId && !store.published.some((p) => p.mediaId === input.replyToId)) {
      throw new ThreadsApiError("validation", "reply_to_id does not exist", 400, 100);
    }
    const id = `c${Date.now()}${store.seq++}`;
    store.containers.set(id, {
      id,
      ownerId: threadsUserId,
      text: input.text,
      replyToId: input.replyToId,
      isMadeWithAi: !!input.isMadeWithAi,
      status: input.text.includes("[mock:in-progress]") ? "IN_PROGRESS" : "FINISHED",
    });
    return { id };
  }

  async getContainerStatus(token: string, containerId: string): Promise<{ status: ContainerStatus; errorMessage?: string }> {
    assertToken(token);
    const c = mockStore().containers.get(containerId);
    if (!c) throw new ThreadsApiError("validation", "Unknown container", 400, 100);
    return { status: c.status };
  }

  async publishContainer(token: string, threadsUserId: string, creationId: string): Promise<{ id: string }> {
    assertToken(token);
    const store = mockStore();
    const c = store.containers.get(creationId);
    if (!c || c.ownerId !== threadsUserId) throw new ThreadsApiError("validation", "Unknown container", 400, 100);
    // 公式と同じく、公開済みのコンテナは既存の投稿IDを返す（二重投稿にならない）
    if (c.mediaId) return { id: c.mediaId };
    if (c.text.includes("[mock:token]")) throw new ThreadsApiError("token", "Error validating access token", 400, 190);
    if (c.text.includes("[mock:transient]")) throw new ThreadsApiError("transient", "An unexpected error has occurred", 500, 2);
    if (c.text.includes("[mock:transient-once]") && !store.failedOnce.has(c.text)) {
      store.failedOnce.add(c.text);
      throw new ThreadsApiError("transient", "An unexpected error has occurred", 500, 2);
    }
    if (c.status !== "FINISHED") throw new ThreadsApiError("validation", "Media not ready", 400, 9007);
    const usage = store.published.filter((p) => !p.replyToId && Date.now() - p.publishedAt.getTime() < 86_400_000).length;
    if (!c.replyToId && usage >= store.quotaTotal) throw new ThreadsApiError("rate_limit", "Publishing limit reached", 400, 4);
    c.mediaId = `m${Date.now()}${store.seq++}`;
    c.status = "PUBLISHED";
    store.published.push({
      mediaId: c.mediaId,
      containerId: c.id,
      text: c.text,
      replyToId: c.replyToId,
      isMadeWithAi: c.isMadeWithAi,
      publishedAt: new Date(),
    });
    return { id: c.mediaId };
  }

  async getPublishingLimit(token: string): Promise<PublishingLimit> {
    assertToken(token);
    const store = mockStore();
    const recent = store.published.filter((p) => Date.now() - p.publishedAt.getTime() < 86_400_000);
    return {
      quotaUsage: recent.filter((p) => !p.replyToId).length,
      quotaTotal: store.quotaTotal,
      replyQuotaUsage: recent.filter((p) => p.replyToId).length,
      replyQuotaTotal: 1000,
    };
  }

  // ── 分析 ──

  private allPosts(): (ThreadsPost & { pattern?: MockHistoryPost["truePattern"] })[] {
    const store = mockStore();
    const published = store.published
      .filter((p) => !p.replyToId)
      .map((p) => ({ id: p.mediaId, media_type: "TEXT_POST", text: p.text, timestamp: p.publishedAt.toISOString(), permalink: `https://www.threads.com/@${MOCK_USER.username}/post/${p.mediaId}` }));
    const history = store.history.map((h) => ({
      id: h.id,
      media_type: h.mediaType,
      text: h.text,
      timestamp: h.postedAt.toISOString(),
      permalink: `https://www.threads.com/@${MOCK_USER.username}/post/${h.id}`,
      pattern: h.truePattern,
    }));
    return [...published, ...history].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  async listMyPosts(token: string, threadsUserId: string, opts: { after?: string; since?: Date; limit?: number } = {}) {
    assertToken(token);
    if (threadsUserId !== MOCK_USER.id) throw new ThreadsApiError("permission", "Unsupported get request", 400, 100);
    const all = this.allPosts().filter((p) => !opts.since || new Date(p.timestamp) >= opts.since);
    const start = opts.after ? Number(opts.after) : 0;
    const limit = Math.min(opts.limit ?? 25, 100);
    const page: ThreadsPost[] = all.slice(start, start + limit).map((p) => ({ id: p.id, media_type: p.media_type, text: p.text, timestamp: p.timestamp, permalink: p.permalink }));
    return { posts: page, after: start + limit < all.length ? String(start + limit) : null };
  }

  async getPostInsights(token: string, mediaId: string): Promise<PostInsights> {
    assertToken(token);
    const store = mockStore();
    const now = store.now ?? Date.now();
    const post = this.allPosts().find((p) => p.id === mediaId);
    if (!post) throw new ThreadsApiError("validation", "Unknown media", 400, 100);
    return mockInsightsFor(post.id, post.text ?? "", new Date(post.timestamp), now, post.pattern);
  }

  async getConversation(token: string, mediaId: string, opts: { after?: string } = {}): Promise<{ replies: ThreadsReply[]; after: string | null }> {
    assertToken(token);
    const store = mockStore();
    const post = this.allPosts().find((p) => p.id === mediaId);
    if (!post) throw new ThreadsApiError("validation", "Unknown media", 400, 100);
    if ((post.text ?? "").includes("[mock:noreplyperm]")) throw new ThreadsApiError("permission", "Application does not have permission for this action", 403, 10);
    const ins = mockInsightsFor(post.id, post.text ?? "", new Date(post.timestamp), store.now ?? Date.now(), post.pattern);
    const all = mockReplies(post.id, ins.replies, new Date(post.timestamp), MOCK_USER.username);
    // ページ送りを確かめられるよう、1ページ25件にする
    const start = opts.after ? Number(opts.after) : 0;
    return { replies: all.slice(start, start + 25), after: start + 25 < all.length ? String(start + 25) : null };
  }

  async getUserInsights(token: string, _threadsUserId: string, since: Date, until: Date): Promise<UserInsights> {
    assertToken(token);
    const now = mockStore().now ?? Date.now();
    const inRange = this.allPosts().filter((p) => {
      const t = new Date(p.timestamp).getTime();
      return t >= since.getTime() && t < until.getTime();
    });
    const sum = (k: keyof PostInsights) =>
      inRange.reduce((s, p) => s + mockInsightsFor(p.id, p.text ?? "", new Date(p.timestamp), now, p.pattern)[k], 0);
    return { views: Math.round(sum("views") * 0.05), likes: sum("likes"), replies: sum("replies"), reposts: sum("reposts"), quotes: sum("quotes"), clicks: Math.round(sum("views") * 0.002) };
  }

  async getFollowersCount(token: string): Promise<number | null> {
    assertToken(token);
    const store = mockStore();
    const now = store.now ?? Date.now();
    // 60日前に1,000人。1日あたり約4人ずつ増え、公開した投稿1件につき3人増える
    const days = (now - (store.anchor - 60 * 86_400_000)) / 86_400_000;
    return Math.round(1000 + days * 4 + store.published.filter((p) => !p.replyToId).length * 3);
  }

  async keywordSearch(token: string, opts: KeywordSearchOptions): Promise<PublicPost[]> {
    assertToken(token);
    const store = mockStore();
    store.calls.keyword_search++;
    if (opts.q.includes("[mock:ratelimit]")) throw new ThreadsApiError("rate_limit", "Application request limit reached", 400, 4);
    if (opts.q.includes("NGワード")) return [];
    if (opts.q.includes("[mock:own]")) {
      return store.history.slice(0, 5).map((p) => ({ id: p.id, text: p.text, media_type: "TEXT_POST", permalink: `https://www.threads.com/@${MOCK_USER.username}/post/${p.id}`, timestamp: p.postedAt.toISOString(), username: MOCK_USER.username }));
    }
    return mockSearch(opts.q, opts.searchType, Math.min(opts.limit ?? 25, 100), store.anchor);
  }

  async profileLookup(token: string, username: string): Promise<PublicProfile> {
    assertToken(token);
    mockStore().calls.profile_lookup++;
    const c = mockFindCompetitor(username);
    // 公式: フォロワー100人以上の公開プロフィールだけ
    if (!c || (c.profile.follower_count ?? 0) < 100) throw new ThreadsApiError("validation", "The requested user could not be found", 400, 100, 2207013);
    return { ...c.profile };
  }

  async profilePosts(token: string, username: string, opts: { limit?: number } = {}): Promise<PublicPost[]> {
    assertToken(token);
    const store = mockStore();
    store.calls.profile_posts++;
    const c = mockFindCompetitor(username);
    if (!c || (c.profile.follower_count ?? 0) < 100) throw new ThreadsApiError("validation", "The requested user could not be found", 400, 100, 2207013);
    return mockProfilePosts(username, Math.min(opts.limit ?? 25, 100), store.anchor);
  }
}

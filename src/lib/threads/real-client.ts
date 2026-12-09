import { env, threadsScopes } from "@/lib/env";
import { classifyThreadsError, ThreadsApiError } from "./errors";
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

/** 公式の下限（これより前の since/until は拒否される） */
const USER_INSIGHTS_MIN_SINCE = 1712991600;
const POST_FIELDS = "id,media_type,text,permalink,timestamp,is_quote_post";
const REPLY_FIELDS = "id,text,username,permalink,timestamp,media_type,is_reply_owned_by_me,hide_status,replied_to,root_post";

type InsightRow = { name: string; values?: { value: number }[]; total_value?: { value: number }; link_total_values?: { value: number }[] };

function metricValue(row: InsightRow | undefined): number | null {
  if (!row) return null;
  if (row.total_value) return row.total_value.value;
  if (row.link_total_values) return row.link_total_values.reduce((s, v) => s + (v.value ?? 0), 0);
  if (row.values) return row.values.reduce((s, v) => s + (v.value ?? 0), 0);
  return null;
}

const PUBLIC_POST_FIELDS = "id,text,media_type,permalink,timestamp,username,has_replies,is_quote_post,is_reply";
const PUBLIC_PROFILE_FIELDS = "username,name,profile_picture_url,biography,is_verified,follower_count,likes_count,quotes_count,replies_count,reposts_count,views_count";

const PROFILE_FIELDS = "id,username,name,threads_profile_picture_url,threads_biography,is_verified";

/**
 * 公式 Threads API（graph.threads.com）を呼ぶクライアント。
 * トークンはURLのクエリに載るため、エラーメッセージ・ログは必ず redact して扱う。
 */
export class RealThreadsClient implements ThreadsClient {
  readonly mode = "real" as const;

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  private base(withVersion = true): string {
    const e = env();
    return withVersion ? `${e.THREADS_API_BASE}/${e.THREADS_API_VERSION}` : e.THREADS_API_BASE;
  }

  private async request<T>(url: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(url, { ...init, cache: "no-store" });
    } catch (e) {
      throw new ThreadsApiError("transient", `Network error: ${(e as Error).message}`);
    }
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!res.ok || (body && typeof body === "object" && "error" in body)) {
      throw classifyThreadsError(res.status, body);
    }
    return body as T;
  }

  buildAuthorizeUrl(state: string): string {
    const e = env();
    const url = new URL(e.THREADS_AUTH_URL);
    url.searchParams.set("client_id", e.THREADS_APP_ID);
    url.searchParams.set("redirect_uri", e.THREADS_REDIRECT_URI);
    url.searchParams.set("scope", threadsScopes().join(","));
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);
    return url.toString();
  }

  async exchangeCode(code: string): Promise<ShortLivedTokenResponse> {
    const e = env();
    const form = new URLSearchParams({
      client_id: e.THREADS_APP_ID,
      client_secret: e.THREADS_APP_SECRET,
      grant_type: "authorization_code",
      redirect_uri: e.THREADS_REDIRECT_URI,
      code,
    });
    return this.request<ShortLivedTokenResponse>(`${this.base(false)}/oauth/access_token`, {
      method: "POST",
      body: form,
    });
  }

  async exchangeLongLived(shortToken: string): Promise<LongLivedTokenResponse> {
    const e = env();
    const url = new URL(`${this.base(false)}/access_token`);
    url.searchParams.set("grant_type", "th_exchange_token");
    url.searchParams.set("client_secret", e.THREADS_APP_SECRET);
    url.searchParams.set("access_token", shortToken);
    return this.request<LongLivedTokenResponse>(url.toString());
  }

  async refreshLongLived(longToken: string): Promise<LongLivedTokenResponse> {
    const url = new URL(`${this.base(false)}/refresh_access_token`);
    url.searchParams.set("grant_type", "th_refresh_token");
    url.searchParams.set("access_token", longToken);
    return this.request<LongLivedTokenResponse>(url.toString());
  }

  async getMe(token: string): Promise<ThreadsProfile> {
    const url = new URL(`${this.base()}/me`);
    url.searchParams.set("fields", PROFILE_FIELDS);
    url.searchParams.set("access_token", token);
    return this.request<ThreadsProfile>(url.toString());
  }

  async createTextContainer(token: string, threadsUserId: string, input: CreateContainerInput): Promise<{ id: string }> {
    const form = new URLSearchParams({ media_type: "TEXT", text: input.text, access_token: token });
    if (input.replyToId) form.set("reply_to_id", input.replyToId);
    if (input.isMadeWithAi) form.set("is_made_with_ai", "true");
    return this.request<{ id: string }>(`${this.base()}/${encodeURIComponent(threadsUserId)}/threads`, {
      method: "POST",
      body: form,
    });
  }

  async getContainerStatus(token: string, containerId: string): Promise<{ status: ContainerStatus; errorMessage?: string }> {
    const url = new URL(`${this.base()}/${encodeURIComponent(containerId)}`);
    url.searchParams.set("fields", "id,status,error_message");
    url.searchParams.set("access_token", token);
    const r = await this.request<{ status: ContainerStatus; error_message?: string }>(url.toString());
    return { status: r.status, errorMessage: r.error_message };
  }

  async publishContainer(token: string, threadsUserId: string, creationId: string): Promise<{ id: string }> {
    const form = new URLSearchParams({ creation_id: creationId, access_token: token });
    return this.request<{ id: string }>(`${this.base()}/${encodeURIComponent(threadsUserId)}/threads_publish`, {
      method: "POST",
      body: form,
    });
  }

  async getPublishingLimit(token: string, threadsUserId: string): Promise<PublishingLimit> {
    type Row = {
      quota_usage?: number;
      config?: { quota_total?: number };
      reply_quota_usage?: number;
      reply_config?: { quota_total?: number };
    };
    const fetchFields = async (fields: string) => {
      const url = new URL(`${this.base()}/${encodeURIComponent(threadsUserId)}/threads_publishing_limit`);
      url.searchParams.set("fields", fields);
      url.searchParams.set("access_token", token);
      const r = await this.request<{ data?: Row[] }>(url.toString());
      return r.data?.[0] ?? {};
    };
    let row: Row;
    try {
      row = await fetchFields("quota_usage,config,reply_quota_usage,reply_config");
    } catch (e) {
      // 返信の枠は threads_manage_replies が必要。権限がなければ投稿の枠だけ見る
      if (e instanceof ThreadsApiError && e.kind === "permission") row = await fetchFields("quota_usage,config");
      else throw e;
    }
    return {
      quotaUsage: row.quota_usage ?? 0,
      quotaTotal: row.config?.quota_total ?? 250,
      replyQuotaUsage: row.reply_quota_usage ?? null,
      replyQuotaTotal: row.reply_config?.quota_total ?? null,
    };
  }

  async listMyPosts(
    token: string,
    threadsUserId: string,
    opts: { after?: string; since?: Date; limit?: number } = {},
  ): Promise<{ posts: ThreadsPost[]; after: string | null }> {
    const url = new URL(`${this.base()}/${encodeURIComponent(threadsUserId)}/threads`);
    url.searchParams.set("fields", POST_FIELDS);
    url.searchParams.set("limit", String(Math.min(opts.limit ?? 100, 100)));
    if (opts.after) url.searchParams.set("after", opts.after);
    if (opts.since) url.searchParams.set("since", String(Math.floor(opts.since.getTime() / 1000)));
    url.searchParams.set("access_token", token);
    const r = await this.request<{ data?: ThreadsPost[]; paging?: { cursors?: { after?: string }; next?: string } }>(url.toString());
    const posts = r.data ?? [];
    // next がなければ最後のページ
    return { posts, after: posts.length && r.paging?.next ? (r.paging.cursors?.after ?? null) : null };
  }

  async getConversation(token: string, mediaId: string, opts: { after?: string } = {}): Promise<{ replies: ThreadsReply[]; after: string | null }> {
    const url = new URL(`${this.base()}/${encodeURIComponent(mediaId)}/conversation`);
    url.searchParams.set("fields", REPLY_FIELDS);
    url.searchParams.set("reverse", "false");
    if (opts.after) url.searchParams.set("after", opts.after);
    url.searchParams.set("access_token", token);
    const r = await this.request<{ data?: ThreadsReply[]; paging?: { cursors?: { after?: string }; next?: string } }>(url.toString());
    const replies = r.data ?? [];
    return { replies, after: replies.length && r.paging?.next ? (r.paging.cursors?.after ?? null) : null };
  }

  async getPostInsights(token: string, mediaId: string): Promise<PostInsights> {
    const url = new URL(`${this.base()}/${encodeURIComponent(mediaId)}/insights`);
    url.searchParams.set("metric", "views,likes,replies,reposts,quotes,shares");
    url.searchParams.set("access_token", token);
    const r = await this.request<{ data?: InsightRow[] }>(url.toString());
    const get = (n: string) => metricValue(r.data?.find((d) => d.name === n)) ?? 0;
    return { views: get("views"), likes: get("likes"), replies: get("replies"), reposts: get("reposts"), quotes: get("quotes"), shares: get("shares") };
  }

  async getUserInsights(token: string, threadsUserId: string, since: Date, until: Date): Promise<UserInsights> {
    const url = new URL(`${this.base()}/${encodeURIComponent(threadsUserId)}/threads_insights`);
    url.searchParams.set("metric", "views,likes,replies,reposts,quotes,clicks");
    url.searchParams.set("since", String(Math.max(USER_INSIGHTS_MIN_SINCE, Math.floor(since.getTime() / 1000))));
    url.searchParams.set("until", String(Math.max(USER_INSIGHTS_MIN_SINCE, Math.floor(until.getTime() / 1000))));
    url.searchParams.set("access_token", token);
    const r = await this.request<{ data?: InsightRow[] }>(url.toString());
    const get = (n: string) => metricValue(r.data?.find((d) => d.name === n));
    return { views: get("views"), likes: get("likes"), replies: get("replies"), reposts: get("reposts"), quotes: get("quotes"), clicks: get("clicks") };
  }

  async getFollowersCount(token: string, threadsUserId: string): Promise<number | null> {
    const url = new URL(`${this.base()}/${encodeURIComponent(threadsUserId)}/threads_insights`);
    url.searchParams.set("metric", "followers_count");
    url.searchParams.set("access_token", token);
    const r = await this.request<{ data?: InsightRow[] }>(url.toString());
    return metricValue(r.data?.find((d) => d.name === "followers_count"));
  }

  async keywordSearch(token: string, opts: KeywordSearchOptions): Promise<PublicPost[]> {
    const url = new URL(`${this.base()}/keyword_search`);
    url.searchParams.set("q", opts.q);
    url.searchParams.set("search_type", opts.searchType);
    url.searchParams.set("search_mode", "KEYWORD");
    url.searchParams.set("fields", PUBLIC_POST_FIELDS);
    url.searchParams.set("limit", String(Math.min(opts.limit ?? 100, 100)));
    url.searchParams.set("access_token", token);
    const r = await this.request<{ data?: PublicPost[] }>(url.toString());
    return r.data ?? [];
  }

  async profileLookup(token: string, username: string): Promise<PublicProfile> {
    const url = new URL(`${this.base()}/profile_lookup`);
    url.searchParams.set("username", username);
    url.searchParams.set("fields", PUBLIC_PROFILE_FIELDS);
    url.searchParams.set("access_token", token);
    return this.request<PublicProfile>(url.toString());
  }

  async profilePosts(token: string, username: string, opts: { limit?: number } = {}): Promise<PublicPost[]> {
    const url = new URL(`${this.base()}/profile_posts`);
    url.searchParams.set("username", username);
    url.searchParams.set("fields", PUBLIC_POST_FIELDS);
    url.searchParams.set("limit", String(Math.min(opts.limit ?? 25, 100)));
    url.searchParams.set("access_token", token);
    const r = await this.request<{ data?: PublicPost[] }>(url.toString());
    return r.data ?? [];
  }
}

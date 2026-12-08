import { env, threadsScopes } from "@/lib/env";
import { classifyThreadsError, ThreadsApiError } from "./errors";
import type { LongLivedTokenResponse, ShortLivedTokenResponse, ThreadsClient, ThreadsProfile } from "./types";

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
}

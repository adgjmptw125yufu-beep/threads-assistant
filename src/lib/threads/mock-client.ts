import { env } from "@/lib/env";
import { ThreadsApiError } from "./errors";
import type { LongLivedTokenResponse, ShortLivedTokenResponse, ThreadsClient, ThreadsProfile } from "./types";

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
    return { ...MOCK_USER };
  }
}

/** Threads API のレスポンス型（使うフィールドのみ） */

export interface ShortLivedTokenResponse {
  access_token: string;
  user_id: string | number;
  token_type?: string;
}

export interface LongLivedTokenResponse {
  access_token: string;
  token_type: string;
  /** 期限までの秒数 */
  expires_in: number;
}

export interface ThreadsProfile {
  id: string;
  username: string;
  name?: string;
  threads_profile_picture_url?: string;
  threads_biography?: string;
  is_verified?: boolean;
}

/**
 * Threads API の操作をまとめたインターフェース。
 * 本番用（real）と開発・テスト用（mock）の実装を差し替えられるようにする。
 * マイルストーンごとにメソッドを追加していく。
 */
export interface ThreadsClient {
  readonly mode: "real" | "mock";
  /** 認可画面のURL */
  buildAuthorizeUrl(state: string): string;
  /** 認可コード → 短期トークン */
  exchangeCode(code: string): Promise<ShortLivedTokenResponse>;
  /** 短期トークン → 長期トークン（約60日） */
  exchangeLongLived(shortToken: string): Promise<LongLivedTokenResponse>;
  /** 長期トークンを更新（発行から24時間以上たち、期限前のもの） */
  refreshLongLived(longToken: string): Promise<LongLivedTokenResponse>;
  /** 自分のプロフィール */
  getMe(token: string): Promise<ThreadsProfile>;
}

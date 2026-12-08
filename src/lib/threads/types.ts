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

export type ContainerStatus = "IN_PROGRESS" | "FINISHED" | "PUBLISHED" | "ERROR" | "EXPIRED";

export interface CreateContainerInput {
  text: string;
  /** 続き（スレッド形式）のときは親投稿の media_id */
  replyToId?: string;
  /** AI生成ラベルを付けるか */
  isMadeWithAi?: boolean;
}

export interface PublishingLimit {
  /** 直近24時間の投稿数と上限 */
  quotaUsage: number;
  quotaTotal: number;
  /** 直近24時間の返信数と上限（権限がない場合は null） */
  replyQuotaUsage: number | null;
  replyQuotaTotal: number | null;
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

  // ── 投稿（M2） ──
  /** メディアコンテナを作る（テキスト投稿） */
  createTextContainer(token: string, threadsUserId: string, input: CreateContainerInput): Promise<{ id: string }>;
  /** コンテナの状態 */
  getContainerStatus(token: string, containerId: string): Promise<{ status: ContainerStatus; errorMessage?: string }>;
  /** コンテナを公開する（同じ creation_id で呼び直しても二重には公開されない） */
  publishContainer(token: string, threadsUserId: string, creationId: string): Promise<{ id: string }>;
  /** 投稿・返信の残り枠 */
  getPublishingLimit(token: string, threadsUserId: string): Promise<PublishingLimit>;
}

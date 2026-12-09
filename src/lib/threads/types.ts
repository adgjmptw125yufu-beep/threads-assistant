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

/** 自分の投稿（GET /{user-id}/threads） */
export interface ThreadsPost {
  id: string;
  media_type: string;
  text?: string;
  permalink?: string;
  timestamp: string;
  is_quote_post?: boolean;
}

/** 投稿ごとのインサイト（GET /{media-id}/insights）。views・shares は公式で「開発中の指標」 */
export interface PostInsights {
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
  shares: number;
}

/** アカウントのインサイト（GET /{user-id}/threads_insights）。views はプロフィールの表示回数 */
export interface UserInsights {
  views: number | null;
  likes: number | null;
  replies: number | null;
  reposts: number | null;
  quotes: number | null;
  clicks: number | null;
}

/** キーワード検索・公開プロフィールの投稿（owner は返らず username で判別する） */
export interface PublicPost {
  id: string;
  text?: string;
  media_type?: string;
  permalink?: string;
  timestamp?: string;
  username?: string;
  has_replies?: boolean;
  is_quote_post?: boolean;
  is_reply?: boolean;
}

/** GET /profile_lookup。likes_count などは「直近7日」の合計 */
export interface PublicProfile {
  username: string;
  name?: string;
  profile_picture_url?: string;
  biography?: string;
  is_verified?: boolean;
  follower_count?: number;
  likes_count?: number;
  quotes_count?: number;
  replies_count?: number;
  reposts_count?: number;
  views_count?: number;
}

/** 自分の投稿への返信（GET /{media-id}/conversation。返信への返信も含む平らな一覧） */
export interface ThreadsReply {
  id: string;
  text?: string;
  username?: string;
  permalink?: string;
  timestamp?: string;
  media_type?: string;
  /** 自分が書いた返信か */
  is_reply_owned_by_me?: boolean;
  /** NOT_HUSHED | UNHUSHED | HIDDEN | COVERED | BLOCKED | RESTRICTED */
  hide_status?: string;
  replied_to?: { id: string };
  root_post?: { id: string };
}

export interface KeywordSearchOptions {
  q: string;
  searchType: "TOP" | "RECENT";
  limit?: number;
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

  // ── 分析（M3） ──
  /** 自分の投稿を新しい順に1ページ分（after はページ送りのカーソル） */
  listMyPosts(token: string, threadsUserId: string, opts?: { after?: string; since?: Date; limit?: number }): Promise<{ posts: ThreadsPost[]; after: string | null }>;
  /** 投稿ごとのインサイト */
  getPostInsights(token: string, mediaId: string): Promise<PostInsights>;
  /** アカウントの期間合計（since〜until） */
  getUserInsights(token: string, threadsUserId: string, since: Date, until: Date): Promise<UserInsights>;
  /** 現在のフォロワー数（期間を指定できないため、毎日保存して推移を作る） */
  getFollowersCount(token: string, threadsUserId: string): Promise<number | null>;
  /** 投稿への返信をすべての深さで（threads_read_replies。古い順、after はページ送りのカーソル） */
  getConversation(token: string, mediaId: string, opts?: { after?: string }): Promise<{ replies: ThreadsReply[]; after: string | null }>;

  // ── 競合分析のAPIモード（M5。threads_keyword_search / threads_profile_discovery の審査後） ──
  /** キーワード検索（審査前は自分の投稿しか返らない。センシティブな語は空） */
  keywordSearch(token: string, opts: KeywordSearchOptions): Promise<PublicPost[]>;
  /** 公開プロフィール（フォロワー100人以上の公開アカウントのみ） */
  profileLookup(token: string, username: string): Promise<PublicProfile>;
  /** 公開プロフィールの最近の投稿 */
  profilePosts(token: string, username: string, opts?: { limit?: number }): Promise<PublicPost[]>;
}

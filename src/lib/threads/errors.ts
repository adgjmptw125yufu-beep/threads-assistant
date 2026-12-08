import { redactSecrets } from "@/lib/crypto";

/**
 * Threads API のエラーを4種類（＋入力エラー）に分類する。
 * - rate_limit: 上限超え（しばらく待てば直る）
 * - token: トークン切れ・無効（再連携が必要）
 * - permission: 権限不足（再連携または審査が必要）
 * - transient: 一時的なエラー（再試行で直る可能性がある）
 * - validation: リクエスト内容の誤り（再試行しても直らない）
 */
export type ThreadsErrorKind = "rate_limit" | "token" | "permission" | "transient" | "validation";

export class ThreadsApiError extends Error {
  constructor(
    public readonly kind: ThreadsErrorKind,
    message: string,
    public readonly status?: number,
    public readonly code?: number,
    public readonly subcode?: number,
  ) {
    super(redactSecrets(message));
    this.name = "ThreadsApiError";
  }

  /** 再試行で直る見込みがあるか */
  get retryable(): boolean {
    return this.kind === "transient" || this.kind === "rate_limit";
  }

  /** 再連携をユーザーに促すべきか */
  get needsReauth(): boolean {
    return this.kind === "token" || this.kind === "permission";
  }
}

interface GraphErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    is_transient?: boolean;
  };
}

/** Graph API 形式のエラーレスポンスを分類する */
export function classifyThreadsError(status: number, body: unknown): ThreadsApiError {
  const err = (body as GraphErrorBody | null)?.error ?? {};
  const code = err.code;
  const subcode = err.error_subcode;
  const message = err.message ?? `HTTP ${status}`;
  const type = err.type ?? "";

  // 上限: 4 (app), 17 (user), 32 (page), 613, 80001 系, HTTP 429
  if (status === 429 || code === 4 || code === 17 || code === 32 || code === 613 || (code !== undefined && code >= 80000 && code < 80100)) {
    return new ThreadsApiError("rate_limit", message, status, code, subcode);
  }
  // トークン: 190（無効・期限切れ）, 102（セッション）, 463/467 サブコード
  if (code === 190 || code === 102 || subcode === 463 || subcode === 467 || type === "OAuthException" && status === 401) {
    return new ThreadsApiError("token", message, status, code, subcode);
  }
  // 権限: 10, 200-299
  if (code === 10 || (code !== undefined && code >= 200 && code < 300) || status === 403) {
    return new ThreadsApiError("permission", message, status, code, subcode);
  }
  if (err.is_transient || status >= 500 || code === 1 || code === 2) {
    return new ThreadsApiError("transient", message, status, code, subcode);
  }
  return new ThreadsApiError("validation", message, status, code, subcode);
}

export function errorKindLabel(kind: ThreadsErrorKind): string {
  switch (kind) {
    case "rate_limit":
      return "APIの上限に達しました。しばらく待ってから再実行されます。";
    case "token":
      return "Threadsとの連携が切れています。再連携してください。";
    case "permission":
      return "必要な権限がありません。再連携して権限を許可してください。";
    case "transient":
      return "一時的なエラーです。自動で再試行します。";
    case "validation":
      return "投稿内容がThreadsの条件を満たしていません。内容を確認してください。";
  }
}

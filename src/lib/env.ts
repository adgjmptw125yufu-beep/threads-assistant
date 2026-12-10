import { z } from "zod";

/**
 * 環境変数の読み込みと検証。秘密情報は this module 経由でのみ参照し、ログには出さない。
 */
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default("http://localhost:3000"),
  THREADS_API_MODE: z.enum(["real", "mock"]).default("mock"),
  THREADS_API_BASE: z.string().url().default("https://graph.threads.com"),
  THREADS_API_VERSION: z.string().default("v1.0"),
  THREADS_AUTH_URL: z.string().url().default("https://threads.com/oauth/authorize"),
  THREADS_APP_ID: z.string().default(""),
  THREADS_APP_SECRET: z.string().default(""),
  THREADS_REDIRECT_URI: z.string().default("http://localhost:3000/api/auth/threads/callback"),
  THREADS_SCOPES: z
    .string()
    .default(
      "threads_basic,threads_content_publish,threads_manage_insights,threads_read_replies,threads_manage_replies,threads_keyword_search,threads_profile_discovery",
    ),
  TOKEN_ENC_KEY: z.string().min(1, "TOKEN_ENC_KEY is required"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 chars"),
  CRON_SECRET: z.string().default(""),
  QSTASH_TOKEN: z.string().default(""),
  QSTASH_CURRENT_SIGNING_KEY: z.string().default(""),
  QSTASH_NEXT_SIGNING_KEY: z.string().default(""),
  /**
   * manual: APIを呼ばない（既定）。依頼文をコピーして claude.ai に貼り、答えを貼り戻す。従量課金なし
   * anthropic: Claude API を呼ぶ（従量課金）。mock: 開発・テスト用
   */
  AI_PROVIDER: z.enum(["manual", "anthropic", "mock"]).default("manual"),
  AI_MODEL: z.string().default("claude-sonnet-5-5"),
  ANTHROPIC_API_KEY: z.string().default(""),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // 値そのものは出さず、どの変数が不正かだけを出す
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment variables: ${names}`);
  }
  cached = parsed.data;
  return cached;
}

/** テスト用: キャッシュをリセットする */
export function resetEnvCache() {
  cached = null;
}

export function threadsScopes(): string[] {
  return env()
    .THREADS_SCOPES.split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

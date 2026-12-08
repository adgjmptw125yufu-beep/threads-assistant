// テスト用の環境変数（本物の秘密情報は使わない）。テストはDBを空にするため、必ずテスト用DBを使う。
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";
process.env.TOKEN_ENC_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.SESSION_SECRET = "test-session-secret-test-session-secret";
process.env.THREADS_API_MODE = "mock";
process.env.THREADS_APP_SECRET = "test-app-secret";
process.env.CRON_SECRET = "test-cron";
process.env.AI_PROVIDER = "mock";

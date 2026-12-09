import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";

/** E2E はモックモード（実際の Threads API・AI は呼ばない）で、テスト用DBに対して実行する */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx prisma migrate deploy && npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: TEST_DB,
      APP_URL: `http://localhost:${PORT}`,
      THREADS_API_MODE: "mock",
      THREADS_REDIRECT_URI: `http://localhost:${PORT}/api/auth/threads/callback`,
      TOKEN_ENC_KEY: Buffer.alloc(32, 9).toString("base64"),
      SESSION_SECRET: "e2e-session-secret-e2e-session-secret",
      THREADS_APP_SECRET: "e2e-app-secret",
      CRON_SECRET: "e2e-cron",
      AI_PROVIDER: "mock",
      NEXT_DIST_DIR: ".next-e2e",
      E2E_TEST_HOOKS: "1",
    },
  },
});

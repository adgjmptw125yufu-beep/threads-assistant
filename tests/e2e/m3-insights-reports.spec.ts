import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";
const sql = (q: string) => execSync(`psql -q -t -A "${TEST_DB}" -c "SET client_min_messages = warning; ${q.replace(/"/g, '\\"')}"`).toString().trim();
const AUTH = { authorization: "Bearer e2e-cron" };

test.beforeEach(async ({ request }) => {
  sql(`TRUNCATE "User", "DeletionRequest" CASCADE`);
  // モックの Threads API の状態もテストごとに消す
  expect((await request.post("/api/test/reset-mock")).ok()).toBe(true);
});

async function onboard(page: Page) {
  await page.goto("/api/auth/threads/login");
  await expect(page).toHaveURL(/\/onboarding\/concept/);
  await page.getByLabel("誰に").fill("30〜40代のデスクワークで肩こりに悩む会社員");
  await page.getByLabel("機能的価値").fill("昼休み5分でできる肩こりストレッチ");
  await page.getByLabel("強み・実績").fill("整体師歴12年、延べ8,000人を施術");
  await page.getByLabel("トンマナ").fill("やさしく、です・ます調");
  await page.getByRole("button", { name: "保存してはじめる" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function syncNow(page: Page) {
  await page.goto("/insights?period=90");
  await page.getByTestId("sync-now").click();
  await expect(page.getByRole("status").filter({ hasText: "取り込み" })).toBeVisible({ timeout: 30_000 });
}

test("過去投稿の取り込み → パターン別の指標 → フック・時間帯・投稿一覧", async ({ page }) => {
  await onboard(page);
  await syncNow(page);
  expect(Number(sql(`SELECT count(*) FROM "OwnPost"`))).toBeGreaterThanOrEqual(48);
  expect(Number(sql(`SELECT count(*) FROM "OwnPost" WHERE pattern IS NULL`))).toBe(0);

  // 概要: 主要指標とフォロワー推移
  await expect(page.getByTestId("stat-posts")).not.toContainText("—");
  await expect(page.getByTestId("stat-er")).toContainText("%");
  await expect(page.getByText("フォロワー数の推移")).toBeVisible();

  // パターン別: 5パターンそれぞれの指標と、目的の指標での判定
  await page.getByRole("link", { name: "パターン別" }).click();
  await expect(page).toHaveURL(/\/insights\/patterns\?period=90/);
  const table = page.getByTestId("pattern-table");
  for (const key of ["hook", "empathy", "question", "howto", "story"]) {
    const row = table.locator(`[data-pattern-row=${key}]`);
    await expect(row).toBeVisible();
    await expect(row.locator("td").nth(1)).not.toHaveText("0");
    await expect(row.locator("[data-verdict]").first()).toBeVisible();
  }
  await expect(table.locator("[data-pattern-row=question] [data-goal=replyRate]")).toHaveAttribute("data-verdict", "good");
  await expect(table.locator("[data-pattern-row=howto] [data-goal=spreadRate]")).toHaveAttribute("data-verdict", "good");

  // フック分析
  await page.getByRole("link", { name: "フック" }).click();
  await expect(page.getByTestId("hook-compare")).toContainText("数字が入っている");

  // 時間帯
  await page.getByRole("link", { name: "時間帯" }).click();
  await expect(page).toHaveURL(/\/insights\/timing/);
  await expect(page.getByTestId("heat-cell").first()).toBeVisible();
  expect(await page.getByTestId("heat-cell").count()).toBeGreaterThan(3);
  await expect(page.getByTestId("best-slots").locator("li").first()).toBeVisible();

  // 投稿一覧: パターンを手で直す
  await page.getByRole("link", { name: "投稿一覧" }).click();
  const first = page.getByTestId("posts-table").locator("tbody tr").first();
  const postId = await first.getAttribute("data-post-row");
  await first.getByLabel("パターン").selectOption("story");
  await first.getByRole("button", { name: "保存" }).click();
  await expect(page.locator(`[data-post-row="${postId}"]`).getByText("手で設定")).toBeVisible();
  expect(sql(`SELECT pattern || ',' || "patternSource" FROM "OwnPost" WHERE id = '${postId}'`)).toBe("story,user");

  // 並び替え（エンゲージメント率）と絞り込み（有益ノウハウ型）
  await page.goto("/insights/posts?period=90&sort=er&pattern=howto&enough=1");
  const rows = page.getByTestId("posts-table").locator("tbody tr");
  expect(await rows.count()).toBeGreaterThan(0);
  for (const sel of await rows.getByLabel("パターン").all()) await expect(sel).toHaveValue("howto");
});

test("改善レポート: 根拠の数字付きの改善案 → ボタン1つで投稿案づくりへ", async ({ page }) => {
  await onboard(page);
  await syncNow(page);

  await page.goto("/reports");
  await page.getByLabel("期間").selectOption("30");
  await page.getByTestId("generate-report").click();
  await expect(page).toHaveURL(/\/reports\/[^/]+$/, { timeout: 30_000 });
  await expect(page.getByTestId("report-summary")).not.toBeEmpty();
  const evidence = page.getByTestId("improvement-evidence");
  expect(await evidence.count()).toBeGreaterThanOrEqual(3);
  expect(await evidence.count()).toBeLessThanOrEqual(5);
  for (const e of await evidence.all()) await expect(e).toHaveText(/[0-9]/);
  await expect(page.getByText("うまくいったこと")).toBeVisible();
  await expect(page.getByTestId("next-week-plan").locator("tbody tr").first()).toBeVisible();

  // 改善案を引き継いで5パターンの投稿案を作る
  await page.getByTestId("use-improvement-0").click();
  await expect(page).toHaveURL(/\/drafts\/new\?reportId=/);
  await expect(page.getByTestId("report-focus")).toBeVisible();
  await page.getByLabel("テーマ（必須）").fill("座り方で変わる肩こり");
  await page.getByLabel("ターゲットの悩み（必須）").fill("夕方になると肩がガチガチ");
  await page.getByLabel("伝えたいこと（必須）").fill("座り方を少し変えるだけで楽になる");
  await page.getByTestId("generate").click();
  await expect(page).toHaveURL(/\/drafts\/batch\//, { timeout: 30_000 });
  await expect(page.getByTestId("draft-card")).toHaveCount(5);
  expect(sql(`SELECT count(*) FROM "PostDraft" WHERE "sourceReportId" IS NOT NULL AND input->>'focus' IS NOT NULL`)).toBe("5");

  // ダッシュボードに直近の指標と最新の改善案
  await page.goto("/dashboard");
  await expect(page.getByTestId("recent-metrics")).toBeVisible();
  await expect(page.getByTestId("latest-report").getByRole("link", { name: "この案で投稿を作る" })).toBeVisible();
});

test("ジョブ: 取り込み・週次レポートは認証が必要で、何度呼んでも重複しない", async ({ page, request }) => {
  expect((await request.post("/api/jobs/sync-insights")).status()).toBe(401);
  expect((await request.post("/api/jobs/weekly-report")).status()).toBe(401);

  await onboard(page);
  const daily = await request.post("/api/jobs/sync-insights", { headers: AUTH, data: { scope: "daily" } });
  expect(daily.status()).toBe(200);
  expect(await daily.json()).toMatchObject({ accounts: 1, failed: 0 });
  const cp = await request.post("/api/jobs/sync-insights", { headers: AUTH, data: { scope: "checkpoints" } });
  expect(await cp.json()).toHaveProperty("checkpoints");

  const w1 = await (await request.post("/api/jobs/weekly-report", { headers: AUTH })).json();
  const w2 = await (await request.post("/api/jobs/weekly-report", { headers: AUTH })).json();
  expect(w1.created).toBe(1);
  expect(w2.created).toBe(0);
  expect(sql(`SELECT count(*) FROM "ImprovementReport" WHERE trigger = 'weekly'`)).toBe("1");
  await page.goto("/dashboard");
  await expect(page.getByText("今週の改善レポートができました。")).toBeVisible();
});

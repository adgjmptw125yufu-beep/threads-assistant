import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";
const sql = (q: string) => execSync(`psql -q -t -A "${TEST_DB}" -c "SET client_min_messages = warning; ${q.replace(/"/g, '\\"')}"`).toString().trim();

test.beforeEach(async ({ request }) => {
  sql(`TRUNCATE "User", "DeletionRequest", "ApiCache" CASCADE`);
  expect((await request.post("/api/test/reset-mock")).ok()).toBe(true);
  // この spec だけ「コピー＆貼り付け」方式（APIを使わない＝従量課金なし）で動かす
  expect((await request.post("/api/test/ai-provider", { data: { provider: "manual" } })).ok()).toBe(true);
});
test.afterEach(async ({ request }) => {
  await request.post("/api/test/ai-provider", { data: { provider: "mock" } });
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

test("APIなし: 依頼文をコピー → claude.ai の回答を貼る → 5パターンの下書きができる", async ({ page, request }) => {
  await onboard(page);
  await page.goto("/drafts/new");
  await expect(page.getByText(/コピーして claude.ai に貼る方式/)).toBeVisible();
  await page.getByLabel("テーマ（必須）").fill("座り方で変わる肩こり");
  await page.getByLabel("ターゲットの悩み（必須）").fill("夕方になると肩がガチガチ");
  await page.getByLabel("伝えたいこと（必須）").fill("座り方を少し変えるだけで、肩の重さはかなり変わる");
  await page.getByTestId("generate").click();

  // AIを呼ばずに「依頼ページ」へ
  await expect(page).toHaveURL(/\/ai\/[^/?]+$/, { timeout: 30_000 });
  const id = page.url().split("/ai/")[1];
  await expect(page.getByTestId("ai-prompt")).toHaveValue(/座り方で変わる肩こり/);
  await expect(page.getByTestId("copy-prompt")).toBeVisible();

  // 壊れた回答 → わかりやすいエラーで止まる（下書きは作られない）
  await page.getByTestId("ai-answer").fill("すみません、わかりません");
  await page.getByTestId("submit-answer").click();
  await expect(page.getByTestId("ai-answer-error")).toContainText("見つかりません");

  // claude.ai の回答（の代わり）を貼る
  const answer = await (await request.get(`/api/test/mock-answer?id=${id}`)).text();
  await page.getByTestId("ai-answer").fill(answer);
  await page.getByTestId("submit-answer").click();
  await expect(page).toHaveURL(/\/drafts\/batch\//, { timeout: 30_000 });
  await expect(page.getByTestId("draft-card")).toHaveCount(5);

  // APIの使用量は数えていない
  expect(sql(`SELECT count(*) FROM "AiUsage"`)).toBe("0");
  expect(sql(`SELECT status FROM "AiRequest" WHERE id = '${id}'`)).toBe("done");
});

test("APIなし: 途中でやめた依頼はダッシュボードに残り、取り消せる", async ({ page }) => {
  await onboard(page);
  await page.goto("/drafts/new");
  await page.getByLabel("テーマ（必須）").fill("朝の首こり");
  await page.getByLabel("ターゲットの悩み（必須）").fill("朝起きると首が回らない");
  await page.getByLabel("伝えたいこと（必須）").fill("枕の高さを見直す");
  await page.getByTestId("generate").click();
  await expect(page).toHaveURL(/\/ai\//, { timeout: 30_000 });

  await page.goto("/dashboard");
  const pending = page.getByTestId("ai-pending");
  await expect(pending).toBeVisible();
  await pending.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/ai\//);
  await page.getByRole("button", { name: "やめる" }).click();
  await page.goto("/dashboard");
  await expect(page.getByTestId("ai-pending")).toHaveCount(0);
});

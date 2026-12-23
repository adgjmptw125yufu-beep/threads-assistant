import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";
const sql = (q: string) => execSync(`psql -q -t -A "${TEST_DB}" -c "SET client_min_messages = warning; ${q.replace(/"/g, '\\"')}"`).toString().trim();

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

async function generate(page: Page) {
  await page.goto("/drafts/new");
  await page.getByLabel("テーマ（必須）").fill("座り方で変わる肩こり");
  await page.getByLabel("ターゲットの悩み（必須）").fill("夕方になると肩がガチガチ。ストレッチしても次の日には戻る");
  await page.getByLabel("伝えたいこと（必須）").fill("座り方を少し変えるだけで、肩の重さはかなり変わる");
  await page.getByTestId("generate").click();
  await expect(page).toHaveURL(/\/drafts\/batch\//, { timeout: 30_000 });
}

test("1つのテーマから5パターン → 編集・AIの再指示 → 予約 → 時刻に1回だけ公開", async ({ page, request }) => {
  await onboard(page);
  await generate(page);

  // 5パターンが並び、それぞれ「太くした要素」が表の定義どおり
  const cards = page.getByTestId("draft-card");
  await expect(cards).toHaveCount(5);
  // どの案にも「この投稿のねらい」が出ている
  await expect(page.getByTestId("draft-aim")).toHaveCount(5);
  const expected: Record<string, string> = { hook: "フック", empathy: "共感", question: "行動", howto: "価値", story: "共感" };
  for (const [key, thick] of Object.entries(expected)) {
    await expect(page.locator(`[data-testid=draft-card][data-pattern=${key}]`).getByText(`太くした要素: ${thick}`)).toBeVisible();
  }

  // 有益ノウハウ型を開いて編集
  await page.locator("[data-testid=draft-card][data-pattern=howto]").getByRole("link", { name: "編集・予約する" }).click();
  await expect(page).toHaveURL(/\/drafts\/[^/]+$/);
  const body = page.getByTestId("body");
  const before = await body.inputValue();

  // AIの再指示「もっと短く」
  await page.getByTestId("rewrite-もっと短く").click();
  await expect(page.getByText(/AIが書き直しました/)).toBeVisible();
  expect((await body.inputValue()).length).toBeLessThan(before.length);

  // 500文字を超えると予約できない → 続きに分けると予約できる
  const shortBody = await body.inputValue();
  await body.fill(`${shortBody}\n\n${"毎日の座り方を少しずつ見直していきましょう。".repeat(25)}`);
  await expect(page.locator("[data-check=length]")).toHaveAttribute("data-status", "fail");
  await expect(page.getByTestId("schedule")).toBeDisabled();
  await page.getByTestId("split").click();
  await expect(page.getByTestId("continuation-0")).toBeVisible();
  await expect(page.locator("[data-check=length]")).toHaveAttribute("data-status", "pass");

  // おすすめ時刻をそのまま使って予約
  await expect(page.getByTestId("schedule")).toBeEnabled();
  await page.getByTestId("schedule").click();
  await expect(page).toHaveURL(/\/schedule\?view=list&scheduled=1/);
  await expect(page.getByRole("status")).toContainText("予約しました");
  const list = page.getByTestId("schedule-list").first();
  await expect(list.locator("[data-status=scheduled]")).toBeVisible();
  await expect(list.getByText(/続き\d件/)).toBeVisible();

  // 予約時刻が来る前のジョブでは公開されない
  const early = await request.post("/api/jobs/publish", { headers: { authorization: "Bearer e2e-cron" } });
  expect(await early.json()).toMatchObject({ published: 0 });

  // 予約時刻を過ぎた状態にしてジョブを2回動かす → 1回だけ公開
  sql(`UPDATE "ScheduledPost" SET "runAt" = now() - interval '1 minute'`);
  const [a, b] = await Promise.all([
    request.post("/api/jobs/publish", { headers: { authorization: "Bearer e2e-cron" } }),
    request.post("/api/jobs/publish", { headers: { authorization: "Bearer e2e-cron" } }),
  ]);
  const results = [await a.json(), await b.json()];
  expect(results[0].published + results[1].published).toBe(1);
  expect(sql(`SELECT status FROM "ScheduledPost"`)).toBe("published");
  // 親＋続き（返信）の media_id が保存されている
  expect(Number(sql(`SELECT jsonb_array_length("mediaIds") FROM "ScheduledPost"`))).toBeGreaterThanOrEqual(2);
  expect(sql(`SELECT count(*) FROM "OwnPost" WHERE "fromSchedule"`)).toBe("1");

  await page.goto("/schedule?view=list");
  await expect(page.getByTestId("schedule-list").last().locator("[data-status=published]")).toBeVisible();

  // カレンダー表示（パターンの色で並ぶ）
  await page.goto("/schedule");
  await expect(page.getByTestId("calendar")).toBeVisible();
});

test("公開に失敗すると通知され、取り消し・再実行ができる", async ({ page, request }) => {
  await onboard(page);
  await generate(page);
  await page.locator("[data-testid=draft-card][data-pattern=question]").getByRole("link", { name: "編集・予約する" }).click();
  const body = page.getByTestId("body");
  // モックの Threads API でトークンエラーを起こす目印
  await body.fill(`${await body.inputValue()}\n[mock:token]`);
  await page.getByTestId("schedule").click();
  await expect(page).toHaveURL(/\/schedule/);

  sql(`UPDATE "ScheduledPost" SET "runAt" = now() - interval '1 minute'`);
  const res = await request.post("/api/jobs/publish", { headers: { authorization: "Bearer e2e-cron" } });
  expect(await res.json()).toMatchObject({ failed: 1 });

  await page.goto("/schedule?view=list");
  await expect(page.locator("[data-status=failed]")).toBeVisible();
  await expect(page.getByText("Threadsとの連携が切れているため")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByText(/公開に失敗しました/)).toBeVisible();
  await expect(page.getByText("Threadsとの連携が切れました")).toBeVisible();

  // 再連携していないので再実行はできない
  await page.goto("/schedule?view=list");
  await page.getByRole("button", { name: "再実行" }).click();
  await expect(page.getByText("Threadsとの連携が切れています。再連携してから再実行してください")).toBeVisible();
  // 再連携すると再実行できる
  await page.goto("/api/auth/threads/login");
  await page.goto("/schedule?view=list");
  await page.getByRole("button", { name: "再実行" }).click();
  await expect(page.getByRole("status")).toContainText("再実行を受け付けました");
});

test("予約を取り消すと公開されない", async ({ page, request }) => {
  await onboard(page);
  await generate(page);
  await page.locator("[data-testid=draft-card][data-pattern=empathy]").getByRole("link", { name: "編集・予約する" }).click();
  await page.getByTestId("schedule").click();
  await expect(page).toHaveURL(/\/schedule/);
  await page.getByRole("button", { name: "取り消す" }).click();
  await expect(page.getByText("まだ予約がありません")).toBeVisible();
  sql(`UPDATE "ScheduledPost" SET "runAt" = now() - interval '1 minute'`);
  const res = await request.post("/api/jobs/publish", { headers: { authorization: "Bearer e2e-cron" } });
  expect(await res.json()).toMatchObject({ published: 0 });
});

test("ジョブ: 公開ジョブも認証なしは401", async ({ request }) => {
  expect((await request.post("/api/jobs/publish")).status()).toBe(401);
});

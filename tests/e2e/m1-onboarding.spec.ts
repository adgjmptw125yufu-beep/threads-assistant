import { expect, test } from "@playwright/test";
import { execSync } from "node:child_process";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";

test.beforeEach(async ({ request }) => {
  // 毎回まっさらな状態から始める
  execSync(`psql -q "${TEST_DB}" -c 'SET client_min_messages = warning; TRUNCATE "User", "DeletionRequest" CASCADE'`);
  // モックの Threads API の状態もテストごとに消す
  expect((await request.post("/api/test/reset-mock")).ok()).toBe(true);
});

test("連携 → コンセプト設定 → プロフィール表示", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText("threads_content_publish")).toBeVisible();

  await page.getByRole("link", { name: "Threadsで連携してはじめる" }).click();
  await expect(page).toHaveURL(/\/onboarding\/concept/);

  // 必須項目が空だとエラー
  await page.getByRole("button", { name: "保存してはじめる" }).click();
  await expect(page.getByText("「ターゲット（誰に）」を入力してください")).toBeVisible();

  await page.getByLabel("誰に").fill("30〜40代のデスクワークで肩こりに悩む会社員");
  await page.getByLabel("機能的価値").fill("昼休み5分でできる肩こりストレッチ");
  await page.getByLabel("強み・実績").fill("整体師歴12年、延べ8,000人を施術");
  await page.getByLabel("トンマナ").fill("やさしく、です・ます調");
  await page.getByLabel("NGワード").fill("絶対、必ず治る");
  await page.getByRole("button", { name: "保存してはじめる" }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  const profile = page.getByTestId("profile-card");
  await expect(profile.getByText("@demo_seitai")).toBeVisible();
  await expect(profile.getByText("デモ整体師")).toBeVisible();
  await expect(page.getByText("必ず治る")).toBeVisible();
  // 5パターンの表
  for (const label of ["フック重視型", "共感型", "問いかけ型", "有益ノウハウ型", "体験談型"]) {
    await expect(page.locator(`[data-pattern]`, { hasText: label }).first()).toBeVisible();
  }
});

test("設定: タイムゾーン保存・連携解除・データ削除", async ({ page }) => {
  await page.goto("/api/auth/threads/login");
  await expect(page).toHaveURL(/\/onboarding\/concept/);
  await page.goto("/settings");

  await page.getByLabel("タイムゾーン").selectOption("UTC");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByRole("status")).toHaveText("保存しました");

  await page.getByRole("button", { name: "連携を解除する" }).click();
  await expect(page.getByText("連携を解除し、トークンを削除しました。")).toBeVisible();
  await expect(page.getByText("Threadsとの連携が切れています")).toBeVisible();

  await page.getByLabel("確認用のユーザー名").fill("wrong");
  await page.getByRole("button", { name: "すべて削除する" }).click();
  await expect(page.getByText("ユーザー名が一致しません。")).toBeVisible();

  await page.getByLabel("確認用のユーザー名").fill("demo_seitai");
  await page.getByRole("button", { name: "すべて削除する" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("未ログインは保護されたページに入れない", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("ジョブ: 認証なしは401、CRON_SECRET付きは実行できる", async ({ request }) => {
  const denied = await request.post("/api/jobs/refresh-tokens");
  expect(denied.status()).toBe(401);
  const ok = await request.post("/api/jobs/refresh-tokens", { headers: { authorization: "Bearer e2e-cron" } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ refreshed: 0 });
});

test("Metaのデータ削除コールバック: 署名が不正なら400", async ({ request }) => {
  const res = await request.post("/api/meta/data-deletion", { form: { signed_request: "bad.sig" } });
  expect(res.status()).toBe(400);
});

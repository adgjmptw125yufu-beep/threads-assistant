import { expect, test } from "@playwright/test";
import { execSync } from "node:child_process";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";
const sql = (q: string) => execSync(`psql -q -t -A "${TEST_DB}" -c "SET client_min_messages = warning; ${q.replace(/"/g, '\\"')}"`).toString().trim();

test.beforeEach(async ({ request }) => {
  sql(`TRUNCATE "User", "DeletionRequest", "ApiCache" CASCADE`);
  expect((await request.post("/api/test/reset-mock")).ok()).toBe(true);
});

test("アカウント設計: シートから貼り付け → 保存 → 投稿画面とホームに反映 → 編集で空にできる", async ({ page }) => {
  await page.goto("/api/auth/threads/login");
  await expect(page).toHaveURL(/\/onboarding\/concept/);

  // 入力エラーで戻っても、書いた内容は消えない
  await page.getByLabel("アカウント名").fill("書きかけ");
  await page.getByRole("button", { name: "保存してはじめる" }).click();
  await expect(page.getByText("「ターゲット（誰に）」を入力してください")).toBeVisible();
  await expect(page.getByLabel("アカウント名")).toHaveValue("書きかけ");

  await page.getByText("スプレッドシートからまとめて入れる").click();
  await page.getByLabel("シートの貼り付け").fill("これは違う");
  await page.getByRole("button", { name: "下の欄に入れる" }).click();
  await expect(page.getByTestId("paste-result")).toContainText("読み取れませんでした");

  const cells = ["みお｜朝5分の家計メモ", '"1行目\n2行目"', "過去と現在", "月5件", "32歳の会社員", "残高を見て落ち込む", "朝5分の家計メモ", "落ち込まない", "私・です・ます調", "メモから始める", '"リンク先：公式LINE\nオファー：家計メモの型（無料）"', "投資のすすめ"];
  await page.getByLabel("シートの貼り付け").fill(cells.join("\n"));
  await page.getByRole("button", { name: "下の欄に入れる" }).click();
  await expect(page.getByTestId("paste-result")).toContainText("12項目");
  await expect(page.getByTestId("concept-filled")).toContainText("12 / 12");
  await expect(page.getByLabel("プロフィール文")).toHaveValue("1行目\n2行目");
  await expect(page.getByLabel("誘導する案件")).toHaveValue("家計メモの型（無料）");
  await page.getByRole("button", { name: "保存してはじめる" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByTestId("concept-summary")).toContainText("投資のすすめ");

  await page.goto("/drafts/week/new");
  await expect(page.getByTestId("concept-note")).toContainText("12 / 12");
  await expect(page.getByLabel("誘導する案件（必須）")).toHaveValue("家計メモの型（無料）");

  await page.getByRole("link", { name: "見直す" }).click();
  await page.getByLabel("最終ゴール").fill("");
  await page.getByLabel("お手本の投稿").evaluate((el) => {
    const data = new DataTransfer();
    data.setData("text/plain", '"1つ目\n続き"\n"2つ目\n続き"');
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.getByTestId("sample-count")).toContainText("2件");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("保存しました。次に作る投稿から反映されます")).toBeVisible();
  expect(sql(`SELECT goal IS NULL AND usp = 'メモから始める' FROM "ConceptProfile"`)).toBe("t");
  await page.goto("/drafts/new");
  await expect(page.getByTestId("concept-note")).toContainText("お手本の投稿 2件");
});

test("ホームの「プロフィールを更新」で、Threadsの最新の名前になる", async ({ page }) => {
  await page.goto("/api/auth/threads/login");
  await expect(page).toHaveURL(/\/onboarding\/concept/);
  sql(`UPDATE "ThreadsAccount" SET username = 'old_name', name = '古い名前'`);
  await page.goto("/dashboard");
  const card = page.getByTestId("profile-card");
  await expect(card).toContainText("@old_name");
  await page.getByTestId("refresh-profile").click();
  await expect(card).toContainText("最新のプロフィールを取り込みました");
  await expect(card).toContainText("@demo_seitai");
  await expect(card).toContainText("デモ整体師");
});

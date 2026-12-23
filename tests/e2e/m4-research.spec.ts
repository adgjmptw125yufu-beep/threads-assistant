import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";
const sql = (q: string) => execSync(`psql -q -t -A "${TEST_DB}" -c "SET client_min_messages = warning; ${q.replace(/"/g, '\\"')}"`).toString().trim();

test.beforeEach(async ({ request }) => {
  sql(`TRUNCATE "User", "DeletionRequest" CASCADE`);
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

const TEXT = (i: number) =>
  [`肩こりのストレッチ、夜だけやっていませんか？(${i})`, "わかります、昼は忙しいですよね。", "① 肩を回す ② 首を傾ける ③ 腕を伸ばす", "1分だけでいいので、タイマーをかけてみて。", "昼休みのストレッチ動画は、LINEで無料でどうぞ。"].join("\n\n");

async function addAccountWithPost(page: Page, i: number) {
  const form = page.getByTestId("account-form");
  await form.getByLabel("アカウント名").fill(`@comp_${i}`);
  await form.getByLabel("フォロワー数", { exact: true }).fill(String(1000 * (i + 1)));
  await form.getByLabel("プロフィール文").fill("肩こり専門の整体師｜LINEで無料動画プレゼント");
  await form.getByTestId("account-add").click();
  const card = page.locator(`[data-testid=account-card][data-username=comp_${i}]`);
  await expect(card).toBeVisible();
  const post = card.getByTestId("post-form");
  await post.getByLabel("投稿URL").fill(`https://www.threads.com/@comp_${i}/post/P${i}`);
  await post.getByLabel("本文").fill(TEXT(i));
  await post.getByLabel("いいね数").fill(String(100 + i * 50));
  await post.getByLabel("返信数").fill(String(10 + i));
  await post.getByTestId("post-add").click();
  await expect(card.getByTestId("post-row")).toHaveCount(1);
}

test("手入力で5アカウント → AIの下書きを直す → 横断比較を確定 → CSV/xlsx → 投稿案へ引き継ぎ", async ({ page }) => {
  test.setTimeout(120_000);
  await onboard(page);

  await page.goto("/research");
  await page.getByTestId("new-research").click();
  await page.getByLabel("競合の対象").fill("30〜40代の肩こりに悩む会社員向け、昼休みのストレッチ紹介");
  await page.getByLabel("検索キーワード").fill("肩こり ストレッチ、デスクワーク 姿勢");
  await page.getByTestId("research-submit").click();
  await expect(page.getByTestId("research-title")).toContainText("昼休みのストレッチ紹介");
  const researchUrl = page.url();
  const researchId = researchUrl.split("/research/")[1];

  // 他人の投稿URLは受け付けない
  await page.getByTestId("account-form").getByLabel("アカウント名").fill("@comp_0");
  await page.getByTestId("account-add").click();
  const card0 = page.locator("[data-testid=account-card][data-username=comp_0]");
  await card0.getByTestId("post-form").getByLabel("投稿URL").fill("https://www.threads.com/@someone/post/X");
  await card0.getByTestId("post-form").getByLabel("本文").fill(TEXT(0));
  await card0.getByTestId("post-form").getByLabel("いいね数").fill("100");
  await card0.getByTestId("post-form").getByLabel("返信数").fill("10");
  await card0.getByTestId("post-add").click();
  await expect(card0.getByRole("alert")).toContainText("@comp_0 の投稿URLではありません");
  await card0.getByTestId("post-form").getByLabel("投稿URL").fill("https://www.threads.com/@comp_0/post/P0");
  await card0.getByTestId("post-add").click();
  await expect(card0.getByTestId("post-row")).toHaveCount(1);

  for (let i = 1; i < 4; i++) await addAccountWithPost(page, i);

  // 4アカウントでは横断比較に進めない
  await page.goto(`/research/${researchId}/compare`);
  await expect(page.getByTestId("compare-locked")).toContainText("あと1件追加してください");

  await page.goto(researchUrl);
  await addAccountWithPost(page, 4);

  // 時短モード: まとめてAIで下書き（「なぜ最後まで読んだか」は空のまま）
  await page.getByTestId("go-analysis").click();
  await page.getByTestId("draft-all").click();
  await expect(page.getByTestId("flash-msg")).toContainText("5件の下書きを作りました");
  await expect(page.getByTestId("compare-blockers")).toContainText("分析が終わっていない投稿が5件あります");

  // 1件ずつ確かめて、自分の感想を書いて保存
  const postIds = sql(
    `SELECT p.id FROM "CompetitorPost" p JOIN "CompetitorAccount" a ON a.id = p."accountId" ORDER BY a."createdAt", p."createdAt"`,
  ).split("\n");
  expect(postIds).toHaveLength(5);
  for (let i = 0; i < 5; i++) {
    await page.goto(`/research/${researchId}/analysis/${postIds[i]}`);
    await expect(page.getByTestId("analysis-editor")).toContainText("AIの下書きです");
    await expect(page.getByLabel("反応が取れている投稿のフック（1行目）")).toHaveValue(/夜だけやっていませんか/);
    await expect(page.getByLabel("1段目の役割")).toHaveValue("フック");
    await expect(page.getByLabel("なぜ最後まで読んだか")).toHaveValue("");
    await page.getByLabel("なぜ最後まで読んだか").fill(`自分も夜だけやっていて図星だった(${i})`);
    await page.getByLabel("実際に登録して、オファーの中身を確認した").check();
    await page.getByTestId("analysis-save-list").click();
    await expect(page).toHaveURL(/\/analysis\?msg=/);
  }

  // 9列の表（PC）／9項目のカード（スマホ）
  const isMobile = (page.viewportSize()?.width ?? 1280) < 768;
  if (!isMobile) {
    const headers = page.getByTestId("sheet-table").locator("thead th");
    await expect(headers).toHaveText([
      "アカウント名",
      "アカウントURL",
      "参考投稿URL",
      "反応が取れている投稿のフック（1行目）",
      "投稿の構成（役割＋仕掛け）",
      "反応の数",
      "集客導線",
      "自分の気づき",
      "なぜ最後まで読んだか",
      "状態",
    ]);
    await expect(page.getByTestId("sheet-row")).toHaveCount(5);
    await expect(page.getByTestId("sheet-row").first()).toContainText("①フック");
  }

  // 横断比較: AIの下書き → 根拠を外すと確定できない → 戻して確定
  await page.getByTestId("go-compare").click();
  await expect(page).toHaveURL(/\/compare/);
  await page.getByTestId("draft-comparison").click();
  await expect(page.getByTestId("flash-msg")).toContainText("AIの下書きを作りました");
  const gaps = page.locator("[data-section=gaps]");
  const gapChecked = gaps.locator("input[type=checkbox]:checked");
  const n = await gapChecked.count();
  expect(n).toBeGreaterThan(0);
  for (let k = 0; k < n; k++) await gapChecked.first().uncheck();
  await page.getByTestId("comparison-finalize").click();
  await expect(page.getByTestId("comparison-error")).toContainText("④ 空いているところ");
  await gaps.locator("input[type=checkbox]").first().check();
  await page.getByTestId("comparison-finalize").click();
  await expect(page.getByTestId("flash-msg")).toContainText("確定しました");
  await expect(page.getByTestId("comparison-finalized")).toBeVisible();
  for (const s of ["common", "differences", "borrow", "gaps"]) {
    await expect(page.locator(`[data-section=${s}] input[type=checkbox]:checked`).first()).toBeVisible();
  }

  // 書き出し（9列）
  const csv = await page.request.get(`/api/export/research/${researchId}/csv`);
  expect(csv.ok()).toBe(true);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const text = await csv.text();
  expect(text.replace(/^﻿/, "").split("\r\n")[0]).toBe(
    "アカウント名,アカウントURL,参考投稿URL,反応が取れている投稿のフック（1行目）,投稿の構成（役割＋仕掛け）,反応の数,集客導線,自分の気づき,なぜ最後まで読んだか",
  );
  expect(text).toContain("自分も夜だけやっていて図星だった(0)");
  const xlsx = await page.request.get(`/api/export/research/${researchId}/xlsx`);
  expect(xlsx.ok()).toBe(true);
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");

  // 投稿案づくりへ引き継ぎ
  await page.getByTestId("use-comparison").click();
  await expect(page).toHaveURL(/\/drafts\/new\?researchId=/);
  await expect(page.getByTestId("handoff-borrow")).toBeVisible();
});

test("書き出しはログインした本人だけ", async ({ page, request }) => {
  await onboard(page);
  await page.goto("/research/new");
  await page.getByLabel("競合の対象").fill("テスト");
  await page.getByLabel("検索キーワード").fill("肩こり");
  await page.getByTestId("research-submit").click();
  await expect(page.getByTestId("research-title")).toBeVisible();
  const id = page.url().split("/research/")[1];
  // ログインしていないリクエスト
  expect((await request.get(`/api/export/research/${id}/csv`)).status()).toBe(401);
  // 存在しない調査
  expect((await page.request.get(`/api/export/research/nope/csv`)).status()).toBe(404);
});

test("学習モード: AIの下書きは出さず、書き終えてからAIの見立てと比べる", async ({ page }) => {
  await onboard(page);
  sql(`UPDATE "User" SET "assistMode" = 'learning'`);
  await page.goto("/research/new");
  await page.getByLabel("競合の対象").fill("学習モードのテスト");
  await page.getByLabel("検索キーワード").fill("肩こり");
  await page.getByTestId("research-submit").click();
  await expect(page.getByTestId("research-title")).toBeVisible();
  await addAccountWithPost(page, 0);
  await page.getByTestId("open-analysis").click();
  await expect(page.getByTestId("draft-analysis")).toHaveCount(0);
  await expect(page.getByTestId("compare-analysis")).toHaveCount(0);

  await page.getByLabel("1段目の仕掛け").fill("問いかけで自分ごとにする");
  await page.getByLabel("置き場所").fill("投稿の最後");
  await page.getByLabel("CTA").fill("LINEで無料でどうぞ");
  await page.getByLabel("リンク先").fill("公式LINE");
  await page.locator("#funnelOffer").fill("不明");
  await page.getByLabel("事実（どんな反応か）").fill("返信が多い");
  await page.getByLabel("理由（なぜそうなったか）").fill("行動を言い当てた");
  await page.getByLabel("自分なら（どう真似して、どこを変えるか）").fill("座り方で真似る");
  await page.getByTestId("analysis-save").click();
  await expect(page.getByTestId("analysis-missing")).toContainText("なぜ最後まで読んだか");
  await page.getByLabel("なぜ最後まで読んだか").fill("図星だった");
  await page.getByTestId("analysis-save").click();
  await expect(page.getByTestId("flash-msg")).toContainText("完成");
  await page.reload();
  await page.getByTestId("compare-analysis").click();
  await expect(page.getByTestId("ai-view")).toContainText("集客導線");
  await expect(page.getByLabel("CTA")).toHaveValue("LINEで無料でどうぞ");
});

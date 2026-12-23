import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";

/**
 * M6: 第1章のループが画面上で一周できる
 *   A 競合分析（横断比較を確定）→ B 借りる型で投稿案 → 予約 → 公開
 *   → C 指標の取り込み → 改善レポート（借りる型の結果）→ 改善案から次の投稿案（B）
 */
const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";
const sql = (q: string) => execSync(`psql -q -t -A "${TEST_DB}" -c "SET client_min_messages = warning; ${q.replace(/"/g, '\\"')}"`).toString().trim();
const CRON = { authorization: "Bearer e2e-cron" };

test.beforeEach(async ({ request }) => {
  sql(`TRUNCATE "User", "DeletionRequest", "ApiCache" CASCADE`);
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

const step = (page: Page, key: string) => page.locator(`[data-testid=loop-step][data-step=${key}]`);

test("ループを一周: 競合分析 → 借りる型で投稿・予約・公開 → 取り込み・改善レポート → 改善案から次の投稿案", async ({ page, request }) => {
  test.setTimeout(240_000);
  await onboard(page);

  // ホーム: ループの最初の一歩は競合分析
  await expect(page.getByTestId("loop-card")).toBeVisible();
  await expect(step(page, "research")).toHaveAttribute("data-done", "0");
  await expect(page.getByTestId("loop-next")).toContainText("横断比較を確定する");

  /* ---------- A: 競合分析 ---------- */
  await page.getByTestId("loop-next").click();
  await page.getByTestId("new-research").click();
  await page.getByLabel("競合の対象").fill("30〜40代の肩こりに悩む会社員向け、昼休みのストレッチ紹介");
  await page.getByLabel("検索キーワード").fill("肩こり ストレッチ");
  await page.getByTestId("research-submit").click();
  await expect(page.getByTestId("research-title")).toBeVisible();
  const researchId = page.url().split("/research/")[1];
  for (let i = 0; i < 5; i++) await addAccountWithPost(page, i);

  await page.getByTestId("go-analysis").click();
  await page.getByTestId("draft-all").click();
  await expect(page.getByTestId("flash-msg")).toContainText("5件の下書きを作りました");
  const postIds = sql(`SELECT p.id FROM "CompetitorPost" p JOIN "CompetitorAccount" a ON a.id = p."accountId" ORDER BY a."createdAt"`).split("\n");
  for (const [i, id] of postIds.entries()) {
    await page.goto(`/research/${researchId}/analysis/${id}`);
    await page.getByLabel("なぜ最後まで読んだか").fill(`自分も夜だけやっていて図星だった(${i})`);
    await page.getByTestId("analysis-save-list").click();
    await expect(page).toHaveURL(/\/analysis\?msg=/);
  }
  await page.getByTestId("go-compare").click();
  await page.getByTestId("draft-comparison").click();
  await expect(page.getByTestId("flash-msg")).toContainText("AIの下書きを作りました");
  await page.getByTestId("comparison-finalize").click();
  await expect(page.getByTestId("comparison-finalized")).toBeVisible();

  /* ---------- B: 借りる型で投稿案 → 予約 → 公開 ---------- */
  await page.getByTestId("use-comparison").click();
  await expect(page.getByTestId("handoff-borrow")).toBeVisible();
  await page.getByLabel("テーマ（必須）").fill("昼休み1分の肩こりケア");
  await page.getByLabel("ターゲットの悩み（必須）").fill("夕方になると肩がガチガチ");
  await page.getByLabel("伝えたいこと（必須）").fill("1分だけでも毎日やれば変わる");
  await page.getByTestId("generate").click();
  await expect(page).toHaveURL(/\/drafts\/batch\//, { timeout: 30_000 });
  await page.locator("[data-testid=draft-card][data-pattern=howto]").getByRole("link", { name: "編集・予約する" }).click();
  await expect(page.getByTestId("schedule")).toBeEnabled();
  await page.getByTestId("schedule").click();
  await expect(page).toHaveURL(/\/schedule\?view=list&scheduled=1/);

  await page.goto("/dashboard");
  await expect(step(page, "research")).toHaveAttribute("data-done", "1");
  await expect(step(page, "research")).toContainText("借りる型:");
  await expect(page.getByTestId("loop-next")).toContainText("投稿案を作って予約する");

  // 予約時刻が来た（時刻を進める）→ ジョブで公開
  sql(`UPDATE "ScheduledPost" SET "runAt" = now() - interval '1 minute'`);
  const pub = await request.post("/api/jobs/publish", { headers: CRON });
  expect((await pub.json()).published).toBe(1);
  // 公開から1日たったことにする（改善レポートは「昨日まで」の期間で作るため）
  sql(`UPDATE "ScheduledPost" SET "publishedAt" = now() - interval '1 day'`);
  sql(`UPDATE "OwnPost" SET "postedAt" = now() - interval '1 day' WHERE "draftId" IS NOT NULL`);

  await page.goto("/dashboard");
  await expect(step(page, "publish")).toHaveAttribute("data-done", "1");
  await expect(step(page, "publish")).toContainText("公開した投稿 1件");
  await expect(page.getByTestId("loop-next")).toContainText("改善レポートを作る");

  /* ---------- C: 取り込み → 改善レポート ---------- */
  await page.goto("/insights?period=90");
  await page.getByTestId("sync-now").click();
  await expect(page.getByRole("status").filter({ hasText: "取り込み" })).toBeVisible({ timeout: 30_000 });
  // 投稿の一覧で、競合分析から作った投稿だとわかる
  await page.goto("/insights/posts?period=7");
  const mine = page.locator("[data-post-row]").filter({ hasText: "競合分析から" });
  await expect(mine).toHaveCount(1);

  await page.goto("/reports");
  await page.getByTestId("generate-report").click();
  await expect(page).toHaveURL(/\/reports\/[^/]+$/, { timeout: 30_000 });
  // 「借りる型」は実際に投稿したので「試行済み」、結果は数字で比べる
  await expect(page.getByText("試行済み")).toBeVisible();
  const results = page.getByTestId("handoff-results");
  await expect(results.locator("tbody tr").first()).toContainText("競合分析の「借りる型」で作った投稿");
  await expect(results.locator("tbody tr").first().locator("td").nth(1)).toHaveText("1");

  await page.goto("/dashboard");
  await expect(step(page, "report")).toHaveAttribute("data-done", "1");
  await expect(page.getByTestId("loop-next")).toContainText("この案で投稿を作る");

  /* ---------- C → B: 改善案から次の投稿案 ---------- */
  await page.getByTestId("loop-next").click();
  await expect(page).toHaveURL(/\/drafts\/new\?reportId=/);
  await expect(page.getByTestId("report-focus")).toBeVisible();
  await page.getByLabel("テーマ（必須）").fill("1行目に数字を入れた肩こりケア");
  await page.getByLabel("ターゲットの悩み（必須）").fill("ストレッチが続かない");
  await page.getByLabel("伝えたいこと（必須）").fill("30秒からでいい");
  await page.getByTestId("generate").click();
  await expect(page).toHaveURL(/\/drafts\/batch\//, { timeout: 30_000 });

  await page.goto("/dashboard");
  await expect(page.getByTestId("loop-complete")).toBeVisible();
  for (const k of ["research", "publish", "report", "next"]) await expect(step(page, k)).toHaveAttribute("data-done", "1");
});

test("返信: 取得 → 集計（まだ答えていない質問）→ AIでまとめる → 次の投稿のテーマへ", async ({ page }) => {
  test.setTimeout(120_000);
  await onboard(page);
  await page.goto("/insights?period=90");
  await page.getByTestId("sync-now").click();
  await expect(page.getByRole("status").filter({ hasText: "取り込み" })).toBeVisible({ timeout: 30_000 });

  // 返信の多い投稿を開く
  await page.goto("/insights/posts?period=90&sort=views");
  const id = sql(
    `SELECT p.id FROM "OwnPost" p JOIN "OwnPostMetric" m ON m."postId" = p.id ORDER BY m.replies DESC LIMIT 1`,
  );
  await page.locator(`[data-post-row="${id}"]`).getByTestId("open-post").click();
  await expect(page).toHaveURL(new RegExp(`/insights/posts/${id}$`));
  await expect(page.getByTestId("post-text")).not.toBeEmpty();

  await page.getByTestId("fetch-replies").click();
  await expect(page.getByTestId("flash-msg")).toContainText(/返信を\d+件取得しました/);
  await expect(page.getByTestId("reply-stats")).toBeVisible();
  await expect(page.getByTestId("reply").first()).toBeAttached();
  await expect(page.getByText("非表示（分析に使いません）")).toBeAttached();
  await expect(page.getByTestId("unanswered-count")).not.toContainText(/^まだ答えていない質問0$/);

  await page.getByTestId("summarize-replies").click();
  await expect(page.getByTestId("flash-msg")).toContainText("返信をまとめました");
  await expect(page.getByTestId("reply-summary")).toContainText("件");
  await page.getByTestId("idea-to-draft").first().click();
  await expect(page).toHaveURL(/\/drafts\/new\?theme=/);
  await expect(page.getByLabel("テーマ（必須）")).not.toHaveValue("");
});

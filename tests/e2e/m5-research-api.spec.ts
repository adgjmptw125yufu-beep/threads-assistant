import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/threads_assistant_test";
const sql = (q: string) => execSync(`psql -q -t -A "${TEST_DB}" -c "SET client_min_messages = warning; ${q.replace(/"/g, '\\"')}"`).toString().trim();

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

const remaining = async (page: Page, kind: string) =>
  Number((await page.locator(`[data-testid=quota-meter] [data-kind=${kind}]`).innerText()).match(/([\d,]+)\s*\/\s*[\d,]+回/)![1].replace(/,/g, ""));

test("APIモード: キーワードから候補 → 5つ選ぶ → 最近の投稿から参考投稿を選ぶ", async ({ page }) => {
  test.setTimeout(120_000);
  await onboard(page);

  // 設定で取得モードをAPIにする
  await page.goto("/settings");
  const card = page.getByTestId("fetch-mode");
  await card.locator("input[value=api]").check();
  await card.getByTestId("save-fetch-mode").click();
  await expect(page.getByText("取得モードを保存しました")).toBeVisible();

  await page.goto("/research/new");
  await page.getByLabel("競合の対象").fill("30〜40代の肩こりに悩む会社員向け、昼休みのストレッチ紹介");
  await page.getByLabel("検索キーワード").fill("肩こり ストレッチ、デスクワーク 姿勢");
  await page.getByTestId("research-submit").click();
  await expect(page.getByTestId("research-title")).toBeVisible();
  const researchId = page.url().split("/research/")[1];

  await page.getByTestId("go-candidates").click();
  await expect(page).toHaveURL(new RegExp(`/research/${researchId}/candidates`));
  expect(await remaining(page, "keyword_search")).toBe(2200);

  // 完了条件: キーワードから候補アカウントが出る
  await page.getByTestId("collect-candidates").click();
  await expect(page.getByTestId("candidate").first()).toBeVisible();
  expect(await page.getByTestId("candidate").count()).toBeGreaterThanOrEqual(7);
  await expect(page.locator("[data-testid=candidate][data-username=katakori_lab]")).toContainText("フォロワー 18,400人");
  await expect(page.locator("[data-testid=candidate][data-username=small_new_acc]")).toContainText("100人未満");
  expect(await remaining(page, "keyword_search")).toBe(2196);

  // もう一度集めてもキャッシュで上限は減らない
  await page.getByTestId("collect-candidates").click();
  await expect(page.getByText("検索4回のうち4回はキャッシュを使用")).toBeVisible();
  expect(await remaining(page, "keyword_search")).toBe(2196);

  // 5つ未満では進めない
  const names = ["katakori_lab", "posture_coach", "seitai_hana", "desk_stretch"];
  for (const n of names) await page.locator(`[data-testid=candidate][data-username=${n}] input`).check();
  await expect(page.getByTestId("chosen-count")).toContainText("あと1つ");
  await expect(page.getByTestId("select-candidates")).toBeDisabled();
  await page.locator("[data-testid=candidate][data-username=hiru_yasumi_yoga] input").check();
  await page.getByTestId("select-candidates").click();
  await expect(page).toHaveURL(new RegExp(`/research/${researchId}$|/research/${researchId}\\?`));
  await expect(page.getByTestId("account-card")).toHaveCount(5);

  // 最近の投稿を取得して、参考投稿を選ぶ（いいね・返信は自分で入力）
  const acc = page.locator("[data-testid=account-card][data-username=katakori_lab]");
  await acc.getByTestId("fetch-recent").click();
  await expect(page.getByText(/最近の投稿を8件取得しました/)).toBeVisible();
  await expect(acc.getByTestId("recent-post")).toHaveCount(8);
  const first = acc.getByTestId("recent-post").filter({ hasText: "夜だけやっていませんか" });
  await first.getByLabel("いいね数").fill("286");
  await first.getByLabel("返信数").fill("38");
  await expect(first.getByLabel("いいね数")).toHaveValue("286");
  await first.getByTestId("pick-post").click();
  await expect(acc.getByTestId("post-row")).toHaveCount(1);
  await expect(acc.getByTestId("post-row")).toContainText("286");
  await expect(acc.getByTestId("recent-post")).toHaveCount(7); // 選んだ投稿は候補から消える

  // 参考投稿は手入力と同じく、分析へ進める
  await acc.getByTestId("open-analysis").click();
  await expect(page).toHaveURL(/\/analysis\//);
});

test("APIモード: 審査前（自分の投稿しか返らない）ときは理由を表示する", async ({ page }) => {
  await onboard(page);
  await page.goto("/settings");
  await page.getByTestId("fetch-mode").locator("input[value=api]").check();
  await page.getByTestId("save-fetch-mode").click();
  await expect(page.getByText("取得モードを保存しました")).toBeVisible();

  await page.goto("/research/new");
  await page.getByLabel("競合の対象").fill("テスト");
  await page.getByLabel("検索キーワード").fill("[mock:own]");
  await page.getByTestId("research-submit").click();
  await page.getByTestId("go-candidates").click();
  await page.getByTestId("collect-candidates").click();
  await expect(page.getByText(/審査/).first()).toBeVisible();
  await expect(page.getByTestId("candidate")).toHaveCount(0);
});

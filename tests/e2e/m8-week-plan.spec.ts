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

test("1週間分: 誘導2回＋5つの型 → 7日分が並ぶ → まとめて予約", async ({ page }) => {
  await onboard(page);
  await page.goto("/drafts");
  await page.getByTestId("new-week").click();
  await expect(page).toHaveURL(/\/drafts\/week\/new/);
  await page.getByTestId("offer-count-2").check();
  await page.getByLabel("誘導する案件（必須）").fill("月4回のオンライン個別ケア（初回30分無料）。申し込みはプロフィールのリンクから");
  await page.getByTestId("generate-week").click();
  await expect(page).toHaveURL(/\/drafts\/week\/[^/]+$/, { timeout: 30_000 });

  const days = page.getByTestId("week-day");
  await expect(days).toHaveCount(7);
  await expect(page.locator('[data-testid="draft-card"][data-kind="offer"]')).toHaveCount(2);
  await expect(page.getByTestId("week-summary")).toContainText("案件への誘導 2件");
  // 7件すべてに「この投稿のねらい」が出ている
  await expect(page.getByTestId("draft-aim")).toHaveCount(7);
  for (const label of ["フック重視型 1", "共感型 1", "問いかけ型 1", "有益ノウハウ型 1", "体験談型 1"]) {
    await expect(page.getByTestId("week-summary")).toContainText(label);
  }
  // 1日目は誘導ではない
  await expect(days.first().locator('[data-kind="offer"]')).toHaveCount(0);

  // 誘導の投稿を開くと、CTAのチェックが「案件への誘導」になっている
  await page.locator('[data-testid="draft-card"][data-kind="offer"]').first().getByRole("link", { name: "編集・予約する" }).click();
  await expect(page).toHaveURL(/\/drafts\/[^/]+$/);
  await expect(page.locator("[data-offer]").first()).toBeVisible();
  await expect(page.getByText("案件への誘導が入っています")).toBeVisible();
  await expect(page.getByTestId("draft-aim")).toContainText("この投稿のねらい");
  await page.getByRole("link", { name: "← 1週間分の一覧に戻る" }).click();

  await page.getByTestId("schedule-week").click();
  await expect(page.getByTestId("week-scheduled")).toContainText("7件を予約しました");
  await expect(page.getByTestId("schedule-week")).toHaveCount(0);
  expect(sql(`SELECT count(*) FROM "ScheduledPost" WHERE status = 'scheduled'`)).toBe("7");
});

test("1日2回: 2つの時刻を選ぶと14件が並び、まとめて予約できる", async ({ page }) => {
  await onboard(page);
  await page.goto("/drafts/week/new");
  await page.getByTestId("per-day-2").click();
  await page.getByLabel("投稿時刻（1つ目）").fill("20:00");
  await page.getByLabel("投稿時刻（2つ目）").fill("20:00");
  await expect(page.getByTestId("generate-week")).toBeDisabled();
  await page.getByLabel("投稿時刻（2つ目）").fill("07:30");
  await page.getByLabel("誘導する案件（必須）").fill("オンライン個別ケア");
  await page.getByTestId("generate-week").click();
  await expect(page).toHaveURL(/\/drafts\/week\/[^/]+$/, { timeout: 30_000 });
  const days = page.getByTestId("week-day");
  await expect(days).toHaveCount(14);
  await expect(days.nth(0)).toContainText("1日目の1回目");
  await expect(days.nth(0)).toContainText("07:30");
  await expect(days.nth(1)).toContainText("20:00");
  await page.getByTestId("schedule-week").click();
  await expect(page.getByTestId("week-scheduled")).toContainText("14件を予約しました");
});

test("AIっぽさをまとめて直す: 予約が外れる → 元に戻せる", async ({ page }) => {
  await onboard(page);
  await page.goto("/drafts/week/new");
  await page.getByLabel("誘導する案件（必須）").fill("オンライン個別ケア");
  await page.getByTestId("generate-week").click();
  await expect(page).toHaveURL(/\/drafts\/week\/[^/]+$/, { timeout: 30_000 });
  await page.getByTestId("schedule-week").click();
  await expect(page.getByTestId("week-scheduled")).toContainText("7件");
  await expect(page.getByTestId("humanize-warning")).toContainText("予約中の7件");
  await page.getByTestId("humanize").click();
  await expect(page.getByTestId("humanize-result")).toContainText("7件を書き直しました。7件の予約を外した");
  await expect(page.getByTestId("draft-card").first()).toContainText("ちょっと聞いてください");
  await expect(page.getByTestId("schedule-week")).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}${test.info().project.name}.png` });
  await page.getByTestId("revert-natural").click();
  await expect(page.getByText("7件を、直す前の文に戻しました")).toBeVisible();
  await expect(page.getByTestId("draft-card").first()).not.toContainText("ちょっと聞いてください");

  await page.getByTestId("draft-card").first().getByRole("link", { name: "編集・予約する" }).click();
  await page.getByTestId("rewrite-AIっぽさを消す").click();
  await expect(page.getByTestId("body")).toHaveValue(/^ちょっと聞いてください/);
});

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { mockStore, resetMockStore } from "@/lib/threads/mock-client";
import { MOCK_HISTORY_COUNT } from "@/lib/threads/mock-history";
import { captureCheckpoints, runInsightsJob, syncAccount } from "@/lib/insights/sync";
import { classifyUnlabeled, setPostPattern } from "@/lib/insights/classify";
import { generateReport, runWeeklyReports, type ReportContent } from "@/lib/insights/report";
import { loadAnalyzedPosts } from "@/lib/insights/data";
import { patternBreakdown } from "@/lib/insights/analytics";

const H = 3_600_000;

async function reset() {
  await prisma.user.deleteMany();
  await prisma.deletionRequest.deleteMany();
  resetMockStore();
}
beforeEach(reset);
afterAll(async () => {
  await reset();
  await prisma.$disconnect();
});

async function setupUser() {
  const userId = await connectAccountFromCode("mock-code");
  await prisma.conceptProfile.create({
    data: { userId, target: "デスクワークの30代", what: "肩こり改善のセルフケア", strengths: "整体師10年", tone: "やさしく", ngWords: [] },
  });
  return userId;
}

describe("importing own posts and insights", () => {
  it("imports past posts, saves metrics and follower snapshots, and classifies posts", async () => {
    const userId = await setupUser();
    const now = new Date();
    const r = await syncAccount(userId, now);
    expect(r.error).toBeUndefined();
    expect(r.imported).toBe(MOCK_HISTORY_COUNT);
    expect(r.metrics).toBe(MOCK_HISTORY_COUNT); // 直近30日 ＋ 古い投稿の初回取り込み
    expect(r.classified).toBe(MOCK_HISTORY_COUNT);

    const posts = await prisma.ownPost.findMany({ include: { metrics: true } });
    // 1日1行の daily（公開から24時間前後の投稿には h24 の checkpoint も付く）
    expect(posts.every((p) => p.metrics.filter((m) => m.checkpoint === "daily").length === 1)).toBe(true);
    expect(posts.every((p) => p.pattern && p.patternSource === "ai" && p.patternReason)).toBe(true);
    const daily = await prisma.accountDailyMetric.findMany({ orderBy: { date: "asc" } });
    expect(daily).toHaveLength(2); // 昨日の合計 ＋ 今日のフォロワー数
    expect(daily[1].followersCount).toBeGreaterThan(1000);
    expect(daily[0].likes).not.toBeNull();
    const acc = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    expect(acc.postsImportedAt).not.toBeNull();
    expect(acc.insightsSyncedAt).not.toBeNull();
  });

  it("Threads側で変えた名前・ユーザーネーム・アイコンを、毎日の取り込みで反映する（アカウント番号は同じ）", async () => {
    const userId = await setupUser();
    const before = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    mockStore().profile = { username: "new_name", name: "新しい名前", threads_profile_picture_url: "https://example.com/new.jpg" };
    await runInsightsJob("daily", new Date());
    const after = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    expect(after).toMatchObject({ username: "new_name", name: "新しい名前", profilePictureUrl: "https://example.com/new.jpg" });
    expect(after.threadsUserId).toBe(before.threadsUserId);
    expect(after.tokenCiphertext).toBe(before.tokenCiphertext);
  });

  it("is idempotent on the same day (no duplicate posts or metrics)", async () => {
    const userId = await setupUser();
    const now = new Date();
    await syncAccount(userId, now);
    const r2 = await syncAccount(userId, new Date(now.getTime() + 60_000));
    expect(r2.imported).toBe(0);
    expect(r2.metrics).toBe(0);
    expect(await prisma.ownPost.count()).toBe(MOCK_HISTORY_COUNT);
    expect(await prisma.ownPostMetric.count({ where: { checkpoint: "daily" } })).toBe(MOCK_HISTORY_COUNT);
    const cps = await prisma.ownPostMetric.groupBy({ by: ["postId", "checkpoint"], _count: true });
    expect(cps.every((c) => c._count === 1)).toBe(true);
  });

  it("the next day saves a new daily metric only for posts from the last 30 days", async () => {
    const userId = await setupUser();
    const now = new Date();
    await syncAccount(userId, now);
    const tomorrow = new Date(now.getTime() + 24 * H);
    const r = await syncAccount(userId, tomorrow);
    const recent = await prisma.ownPost.count({ where: { postedAt: { gte: new Date(tomorrow.getTime() - 30 * 24 * H) } } });
    expect(r.metrics).toBe(recent);
    expect(recent).toBeLessThan(MOCK_HISTORY_COUNT);
  });

  it("keeps the pattern of scheduled posts and of posts the user corrected", async () => {
    const userId = await setupUser();
    const acc = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    const latest = mockStore().history[0];
    await prisma.ownPost.create({
      data: { accountId: acc.id, mediaId: latest.id, postedAt: latest.postedAt, pattern: "story", patternSource: "schedule", fromSchedule: true },
    });
    await syncAccount(userId);
    expect((await prisma.ownPost.findUniqueOrThrow({ where: { mediaId: latest.id } })).pattern).toBe("story");

    const other = await prisma.ownPost.findFirstOrThrow({ where: { patternSource: "ai" } });
    await setPostPattern(userId, other.id, "question");
    await prisma.ownPost.updateMany({ where: { patternSource: "ai" }, data: { pattern: null, patternSource: null } });
    await classifyUnlabeled(userId);
    expect(await prisma.ownPost.findUniqueOrThrow({ where: { id: other.id } })).toMatchObject({ pattern: "question", patternSource: "user" });
  });

  it("still imports when the AI limit is reached (classification waits)", async () => {
    const userId = await setupUser();
    await prisma.user.update({ where: { id: userId }, data: { aiDailyLimit: 0 } });
    const r = await syncAccount(userId);
    expect(r.imported).toBe(MOCK_HISTORY_COUNT);
    expect(r.classified).toBe(0);
    expect(await prisma.ownPost.count({ where: { pattern: null } })).toBe(MOCK_HISTORY_COUNT);
  });

  it("does not let another user change the pattern", async () => {
    const userId = await setupUser();
    await syncAccount(userId);
    const p = await prisma.ownPost.findFirstOrThrow({});
    const other = await prisma.user.create({ data: {} });
    await expect(setPostPattern(other.id, p.id, "hook")).rejects.toThrow("見つかりません");
  });

  it("marks the account for reconnection when the token is invalid", async () => {
    const userId = await setupUser();
    const { encryptSecret } = await import("@/lib/crypto");
    await prisma.threadsAccount.update({ where: { userId }, data: { tokenCiphertext: encryptSecret("bad-token", process.env.TOKEN_ENC_KEY!) } });
    const r = await syncAccount(userId);
    expect(r.error).toBeTruthy();
    expect((await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } })).needsReauth).toBe(true);
    // 再連携が必要なアカウントは日次ジョブの対象外
    expect((await runInsightsJob("daily")).accounts).toBe(0);
  });
});

describe("1h / 24h / 7d checkpoints", () => {
  it("saves each checkpoint once, only inside its window", async () => {
    const userId = await setupUser();
    const acc = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    const T = new Date("2026-12-01T12:00:00Z");
    const h = mockStore().history[0];
    const post = await prisma.ownPost.create({ data: { accountId: acc.id, mediaId: h.id, postedAt: T, pattern: "howto", patternSource: "schedule" } });
    const cps = async () => (await prisma.ownPostMetric.findMany({ where: { postId: post.id }, orderBy: { capturedAt: "asc" } })).map((m) => m.checkpoint);

    expect(await captureCheckpoints(new Date(T.getTime() + 30 * 60_000))).toBe(0);
    expect(await captureCheckpoints(new Date(T.getTime() + 1.2 * H))).toBe(1);
    expect(await captureCheckpoints(new Date(T.getTime() + 1.5 * H))).toBe(0);
    expect(await captureCheckpoints(new Date(T.getTime() + 10 * H))).toBe(0);
    expect(await captureCheckpoints(new Date(T.getTime() + 25 * H))).toBe(1);
    // 7日後の窓を過ぎたら取らない（遅れた数字は比べられないため）
    expect(await captureCheckpoints(new Date(T.getTime() + 10 * 24 * H))).toBe(0);
    expect(await cps()).toEqual(["h1", "h24"]);
    expect(await captureCheckpoints(new Date(T.getTime() + 7 * 24 * H + H))).toBe(1);
    expect(await cps()).toEqual(["h1", "h24", "d7"]);
  });
});

describe("pattern breakdown on imported data", () => {
  it("aggregates all 5 patterns from the imported posts", async () => {
    const userId = await setupUser();
    await syncAccount(userId);
    const rows = patternBreakdown(await loadAnalyzedPosts(userId), [], "Asia/Tokyo");
    expect(rows.map((r) => r.pattern)).toEqual(["hook", "empathy", "question", "howto", "story"]);
    for (const r of rows) expect(r.posts).toBeGreaterThan(0);
    // モックのデータは問いかけ型の返信率が高く、有益ノウハウ型の拡散率が高い
    const q = rows.find((r) => r.pattern === "question")!;
    const h = rows.find((r) => r.pattern === "howto")!;
    expect(q.replyRate!).toBeGreaterThan(h.replyRate!);
    expect(h.spreadRate!).toBeGreaterThan(q.spreadRate!);
  });
});

describe("improvement report", () => {
  it("creates a report with evidence numbers and a next-week plan", async () => {
    const userId = await setupUser();
    await syncAccount(userId);
    const report = await generateReport(userId, { trigger: "manual", days: 30 });
    const c = report.content as unknown as ReportContent;
    expect(c.improvements.length).toBeGreaterThanOrEqual(3);
    expect(c.improvements.length).toBeLessThanOrEqual(5);
    for (const i of c.improvements) {
      expect(i.evidence).toMatch(/[0-9]/);
      expect(i.what && i.why && i.how && i.metric).toBeTruthy();
    }
    const ids = new Set((await prisma.ownPost.findMany({ select: { id: true } })).map((p) => p.id));
    for (const w of [...c.wins, ...c.losses]) expect(ids.has(w.post_id)).toBe(true);
    expect(c.next_week_plan.length).toBeGreaterThan(0);
    const input = report.metricsInput as { sample: { posts: number; tentative: boolean } };
    expect(input.sample.posts).toBeGreaterThanOrEqual(10);
    expect(input.sample.tentative).toBe(false);
  });

  it("marks every idea as a hypothesis when there are fewer than 10 posts", async () => {
    const userId = await setupUser();
    await syncAccount(userId);
    const report = await generateReport(userId, { trigger: "manual", days: 7 });
    const c = report.content as unknown as ReportContent;
    expect((report.metricsInput as { sample: { posts: number } }).sample.posts).toBeLessThan(10);
    expect(c.improvements.every((i) => i.confidence === "仮説")).toBe(true);
  });

  it("weekly job creates one report per week and notifies", async () => {
    const userId = await setupUser();
    await syncAccount(userId);
    expect(await runWeeklyReports()).toMatchObject({ created: 1 });
    expect(await runWeeklyReports()).toMatchObject({ created: 0, skipped: 1 });
    expect(await prisma.notification.count({ where: { userId, kind: "weekly_report" } })).toBe(1);
  });
});

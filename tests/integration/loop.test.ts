import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { mockStore, resetMockStore } from "@/lib/threads/mock-client";
import { syncAccount } from "@/lib/insights/sync";
import { fetchReplies, replyStats, storedReplies, summarizeReplies } from "@/lib/insights/replies";
import { generateReport, type ReportContent } from "@/lib/insights/report";
import { generateDraftBatch } from "@/lib/drafts/service";
import { scheduleDraft } from "@/lib/publishing/schedule";
import { runPublishJob } from "@/lib/publishing/publisher";
import { loadLoopFacts, loopSteps } from "@/lib/loop/status";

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

describe("replies to own posts (threads_read_replies)", () => {
  it("fetches all pages, counts questions, and summarizes with AI", async () => {
    const userId = await setupUser();
    await syncAccount(userId, new Date());
    // いちばん返信の多い投稿（モックは1ページ25件なので、ページ送りも確かめる）
    const candidates = await prisma.ownPost.findMany({ include: { metrics: { orderBy: { capturedAt: "desc" }, take: 1 } } });
    const target = candidates.sort((a, b) => (b.metrics[0]?.replies ?? 0) - (a.metrics[0]?.replies ?? 0))[0];
    expect(target.metrics[0].replies).toBeGreaterThan(25);

    const n = await fetchReplies(userId, target.id);
    expect(n).toBeGreaterThan(25);
    const saved = await prisma.ownPost.findUniqueOrThrow({ where: { id: target.id } });
    const replies = storedReplies(saved.replies);
    expect(replies).toHaveLength(n);
    const s = replyStats(replies);
    expect(s.mine).toBe(1);
    expect(s.hidden).toBe(1);
    expect(s.questions).toBeGreaterThan(0);
    expect(s.unanswered.length).toBe(s.questions - 1);

    const sum = await summarizeReplies(userId, target.id);
    expect(sum.themes.reduce((a, t) => a + t.count, 0)).toBeLessThanOrEqual(s.fromOthers);
    expect((await prisma.ownPost.findUniqueOrThrow({ where: { id: target.id } })).replySummary).not.toBeNull();
    // 取り直すと、同じ件数で置き換わり、古い要約は消える
    expect(await fetchReplies(userId, target.id)).toBe(n);
    expect((await prisma.ownPost.findUniqueOrThrow({ where: { id: target.id } })).replySummary).toBeNull();
  });

  it("explains a missing permission and does not let other users read replies", async () => {
    const userId = await setupUser();
    const acc = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    mockStore().published.push({ mediaId: "mperm", containerId: "c", text: "テスト [mock:noreplyperm]", publishedAt: new Date(), isMadeWithAi: false });
    const post = await prisma.ownPost.create({ data: { accountId: acc.id, mediaId: "mperm", text: "テスト [mock:noreplyperm]", postedAt: new Date() } });
    await expect(fetchReplies(userId, post.id)).rejects.toThrow("threads_read_replies");
    await expect(summarizeReplies(userId, post.id)).rejects.toThrow("返信を取得");

    const other = await prisma.user.create({ data: {} });
    await expect(fetchReplies(other.id, post.id)).rejects.toThrow("投稿が見つかりません");
  });
});

describe("the loop on chapter 1: A → B → C → B", () => {
  it("tracks a post made from the competitor analysis through to the report and the next draft", async () => {
    const userId = await setupUser();
    await syncAccount(userId, new Date());

    // A: 横断比較を確定（手入力モードの流れは research.test.ts で確認済み）
    const research = await prisma.competitorResearch.create({ data: { userId, targetDesc: "肩こり", keywords: ["肩こり"], mode: "manual" } });
    await prisma.crossComparison.create({
      data: {
        researchId: research.id,
        common: [],
        differences: [],
        borrow: { pattern: "1行目で場面を言い当て、①②③で手順を出す", reason: "上位5アカウント中4つが使用", evidence: [] },
        gaps: [{ point: "昼休みの職場でできるもの", evidence: [] }],
        author: "user",
        finalizedAt: new Date(),
      },
    });
    let loop = loopSteps(await loadLoopFacts(userId));
    expect(loop.next).toBe("publish");

    // B: 借りる型を渡して投稿案を作り、予約して公開
    const batchId = await generateDraftBatch(userId, { theme: "昼休みの肩こりケア", concern: "夕方に肩が重い", message: "1分でいい" });
    const draft = await prisma.postDraft.findFirstOrThrow({ where: { batchId, pattern: "howto" } });
    expect(draft.sourceResearchId).toBe(research.id);
    const now = new Date();
    const runAt = new Date(now.getTime() - 2 * H);
    await scheduleDraft(userId, draft.id, runAt, new Date(runAt.getTime() - 10 * 60_000));
    const pub = await runPublishJob({}, { now: () => runAt, sleep: async () => {}, pollIntervalMs: 1, maxWaitMs: 3 });
    expect(pub.published).toBe(1);
    const own = await prisma.ownPost.findFirstOrThrow({ where: { draftId: draft.id } });
    expect(own.fromSchedule).toBe(true);
    loop = loopSteps(await loadLoopFacts(userId));
    expect(loop.next).toBe("report");

    // C: 指標を取り込み、改善レポート。「借りる型」は実際の投稿から「試行済み」になる
    await syncAccount(userId, now);
    const report = await generateReport(userId, { trigger: "manual", now: new Date(now.getTime() + 24 * H) });
    const c = report.content as unknown as ReportContent;
    expect(c.handoff_results?.from_research.posts).toBe(1);
    const borrow = c.borrow_gap_review.find((b) => b.kind === "借りる型")!;
    expect(borrow.status).toBe("試行済み");
    expect(borrow.result).toMatch(/[0-9]/);
    loop = loopSteps(await loadLoopFacts(userId));
    expect(loop.next).toBe("next");

    // C → B: レポートの改善案から次の投稿案を作ると、一周
    await generateDraftBatch(userId, { theme: "次のテーマ", concern: "x", message: "y", focus: c.improvements[0].what }, { reportId: report.id });
    loop = loopSteps(await loadLoopFacts(userId));
    expect(loop.completed).toBe(true);
  });
});

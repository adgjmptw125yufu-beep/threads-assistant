import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
import { prisma } from "@/lib/db";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { resetMockStore } from "@/lib/threads/mock-client";
import { setAiProviderOverride } from "@/lib/ai/provider";
import { AiManualPending } from "@/lib/ai/manual";
import { runMockTask } from "@/lib/ai/mock";
import { generateWeekPlan, scheduleWeekPlan, planLabel, addDays, type WeekInput } from "@/lib/drafts/week";
import { generateDraftBatch, regenerateDraft, rewriteDraft } from "@/lib/drafts/service";
import { formatTz } from "@/lib/time";
import { resumeWithAnswer } from "@/server/ai-resume";

async function reset() {
  await prisma.user.deleteMany();
  await prisma.deletionRequest.deleteMany();
  resetMockStore();
}
beforeEach(reset);
afterEach(() => setAiProviderOverride(null));
afterAll(async () => {
  await reset();
  await prisma.$disconnect();
});

async function setupUser() {
  const userId = await connectAccountFromCode("mock-code");
  await prisma.conceptProfile.create({
    data: { userId, target: "デスクワークの30代", what: "肩こり改善のセルフケア", strengths: "整体師10年", tone: "やさしく", ngWords: [], offer: "オンライン個別ケア" },
  });
  return userId;
}

const input = (offerCount: 1 | 2): WeekInput => ({
  startDate: addDays(formatTz(new Date(), "Asia/Tokyo", "yyyy-MM-dd"), 2),
  time: "07:30",
  offerCount,
  offer: "月4回のオンライン個別ケア（初回30分無料）。申し込みはプロフィールのリンクから",
});

describe("1週間分の投稿プラン", () => {
  it("7日分を作り、誘導は指定の回数、ほかは5つの型をすべて使い、提案の日時を持つ", async () => {
    const userId = await setupUser();
    const id = await generateWeekPlan(userId, input(2));
    const drafts = await prisma.postDraft.findMany({ where: { batchId: id }, orderBy: { planDay: "asc" } });
    expect(drafts.map((d) => d.planDay)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const offers = drafts.filter((d) => d.ctaType === "offer");
    expect(offers).toHaveLength(2);
    expect(offers.every((d) => d.ctaStrength === "強" && d.ctaText)).toBe(true);
    expect(new Set(drafts.filter((d) => d.ctaType !== "offer").map((d) => d.pattern)).size).toBe(5);
    // 日本時間の 07:30、1日ずつ
    expect(drafts.map((d) => formatTz(d.plannedAt!, "Asia/Tokyo", "HH:mm"))).toEqual(Array(7).fill("07:30"));
    expect(formatTz(drafts[0].plannedAt!, "Asia/Tokyo", "yyyy-MM-dd")).toBe(input(2).startDate);
    expect(drafts[6].plannedAt!.getTime() - drafts[0].plannedAt!.getTime()).toBe(6 * 86_400_000);
    // どの投稿にも「ねらい」がある
    expect(drafts.every((d) => (d.aim ?? "").length > 10)).toBe(true);
    // チェックで止まる投稿はない
    expect(drafts.every((d) => !(d.checks as { status: string }[]).some((c) => c.status === "fail"))).toBe(true);
  });

  it("5パターンの投稿案にも「ねらい」（誰に・何を思い出してもらい、どんな反応をねらうか）が入り、書き直しても残る", async () => {
    const userId = await setupUser();
    const id = await generateDraftBatch(userId, { theme: "夕方の肩こり", concern: "夕方に肩が重い", message: "1分でいい" });
    const drafts = await prisma.postDraft.findMany({ where: { batchId: id } });
    expect(drafts).toHaveLength(5);
    const q = drafts.find((d) => d.pattern === "question")!;
    expect(q.aim).toContain("返信");
    expect(drafts.find((d) => d.pattern === "howto")!.aim).toContain("保存");
    const r = await rewriteDraft(userId, { pattern: q.pattern, body: q.body, continuation: q.continuation, ctaText: q.ctaText, emphasisNote: q.emphasisNote, aim: q.aim }, "もっと短く");
    expect(r.draft.aim).toBe(q.aim);
  });

  it("まとめて予約すると、7件が提案の日時で予約される（2回目は何もしない）", async () => {
    const userId = await setupUser();
    const id = await generateWeekPlan(userId, input(1));
    const r = await scheduleWeekPlan(userId, id);
    expect(r).toEqual({ scheduled: 7, skipped: [] });
    const drafts = await prisma.postDraft.findMany({ where: { batchId: id }, include: { schedule: true } });
    expect(drafts.every((d) => d.status === "scheduled" && d.schedule!.runAt.getTime() === d.plannedAt!.getTime())).toBe(true);
    expect(await scheduleWeekPlan(userId, id)).toEqual({ scheduled: 0, skipped: [] });
  });

  it("1日2投稿なら14件を作り、毎日2つの時刻でまとめて予約できる", async () => {
    const userId = await setupUser();
    const id = await generateWeekPlan(userId, { ...input(2), time2: "20:00" });
    const drafts = await prisma.postDraft.findMany({ where: { batchId: id }, orderBy: { plannedAt: "asc" } });
    expect(drafts.map((d) => d.planDay)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
    expect(drafts.map((d) => formatTz(d.plannedAt!, "Asia/Tokyo", "HH:mm"))).toEqual(Array(7).fill(["07:30", "20:00"]).flat());
    expect(drafts.filter((d) => d.ctaType === "offer")).toHaveLength(2);
    expect(planLabel(drafts[5])).toBe("3日目の2回目");
    expect(await scheduleWeekPlan(userId, id)).toEqual({ scheduled: 14, skipped: [] });
  });

  it("過ぎた日の投稿は飛ばして、理由を返す", async () => {
    const userId = await setupUser();
    const id = await generateWeekPlan(userId, input(1));
    const day1 = await prisma.postDraft.findFirstOrThrow({ where: { batchId: id, planDay: 1 } });
    await prisma.postDraft.update({ where: { id: day1.id }, data: { plannedAt: new Date(Date.now() - 3600_000) } });
    const r = await scheduleWeekPlan(userId, id);
    expect(r.scheduled).toBe(6);
    expect(r.skipped).toEqual([{ label: "1日目", reason: expect.stringContaining("過ぎています") }]);
  });

  it("プランの投稿は「このパターンだけ作り直す」をしない（誘導が消えないように）", async () => {
    const userId = await setupUser();
    const id = await generateWeekPlan(userId, input(1));
    const d = await prisma.postDraft.findFirstOrThrow({ where: { batchId: id, planDay: 2 } });
    await expect(regenerateDraft(userId, d.id)).rejects.toThrow("AIに再指示");
  });

  it("コピー＆貼り付け方式でも作れる（APIを使わない）", async () => {
    setAiProviderOverride("manual");
    const userId = await setupUser();
    let reqId = "";
    try {
      await generateWeekPlan(userId, input(1));
    } catch (e) {
      if (!(e instanceof AiManualPending)) throw e;
      reqId = e.requestId;
    }
    const req = await prisma.aiRequest.findUniqueOrThrow({ where: { id: reqId } });
    expect(req.task).toBe("week-plan");
    expect(req.prompt).toContain("1件");
    expect(req.prompt).toContain("月4回のオンライン個別ケア");
    const resume = { action: "drafts.week", args: { input: input(1) } };
    const url = await resumeWithAnswer(userId, { ...req, resume }, runMockTask("week-plan", req.vars as Record<string, unknown>));
    expect(url).toMatch(/^\/drafts\/week\//);
    expect(await prisma.postDraft.count({ where: { planDay: { not: null } } })).toBe(7);
    expect(await prisma.aiUsage.count()).toBe(0);
  });
});

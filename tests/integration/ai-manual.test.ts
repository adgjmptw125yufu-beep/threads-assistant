import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
import { generateWeekPlan } from "@/lib/drafts/week";
import { prisma } from "@/lib/db";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { resetMockStore } from "@/lib/threads/mock-client";
import { setAiProviderOverride } from "@/lib/ai/provider";
import { AiManualPending } from "@/lib/ai/manual";
import { runMockTask } from "@/lib/ai/mock";
import { consumeAiQuota } from "@/lib/ai/usage";
import { generateDraftBatch, rewriteDraft } from "@/lib/drafts/service";
import { syncAccount } from "@/lib/insights/sync";
import { runWeeklyReports } from "@/lib/insights/report";
import { resumeWithAnswer } from "@/server/ai-resume";

async function reset() {
  await prisma.user.deleteMany();
  await prisma.deletionRequest.deleteMany();
  resetMockStore();
}
beforeEach(async () => {
  await reset();
  setAiProviderOverride("manual");
});
afterEach(() => setAiProviderOverride(null));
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

const INPUT = { theme: "昼休みの肩こりケア", concern: "夕方に肩が重い", message: "1分でいい" };

async function pending(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof AiManualPending) return e.requestId;
    throw e;
  }
  throw new Error("expected AiManualPending");
}

describe("アカウント設計", () => {
  it("5パターン・1週間分・書き直しの依頼文すべてに、設計の全項目と守り方が入る", async () => {
    const userId = await setupUser();
    const design = {
      accountName: "設計1", bio: "設計2", character: "設計3", goal: "設計4", target: "設計5", pains: "設計6",
      what: "設計7", emotionalValue: "設計8", tone: "設計9", usp: "設計10", funnel: "設計11", avoid: "設計12",
    };
    await prisma.conceptProfile.update({ where: { userId }, data: { ...design, samplePosts: "お手本A\n---\nお手本B" } });
    const ids = [
      await pending(generateDraftBatch(userId, INPUT)),
      await pending(generateWeekPlan(userId, { startDate: "2030-01-07", time: "07:30", offerCount: 1, offer: "個別相談" })),
      await pending(rewriteDraft(userId, { pattern: "howto", body: "本文", continuation: [], ctaText: "保存してね" }, "短く")),
    ];
    for (const id of ids) {
      const { prompt } = await prisma.aiRequest.findUniqueOrThrow({ where: { id } });
      for (const v of Object.values(design)) expect(prompt).toContain(`】\n${v}\n`);
      expect(prompt).toContain("アカウント設計の守り方");
      expect(prompt).toContain("<お手本 2>\nお手本B\n</お手本 2>");
      expect(prompt).not.toMatch(/\{\{/);
    }
  });
});

describe("copy & paste mode (no API, no usage-based cost)", () => {
  it("creates a request instead of calling the API, then continues with the pasted answer", async () => {
    const userId = await setupUser();
    const id = await pending(generateDraftBatch(userId, INPUT));
    const req = await prisma.aiRequest.findUniqueOrThrow({ where: { id } });
    expect(req).toMatchObject({ userId, task: "post-drafts", status: "pending" });
    expect(req.prompt).toContain("昼休みの肩こりケア");
    expect(req.prompt).toContain("```json");
    // 秘密の情報は依頼文に入らない
    const acc = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    expect(req.prompt).not.toContain(acc.tokenCiphertext ?? "@@none@@");
    expect(await prisma.postDraft.count()).toBe(0);
    // APIの1日の上限は数えない
    expect((await consumeAiQuota(userId)).used).toBe(0);
    expect(await prisma.aiUsage.count()).toBe(0);

    await prisma.aiRequest.update({ where: { id }, data: { resume: { action: "drafts.generate", args: { input: INPUT, opts: {} } } } });
    const answer = runMockTask("post-drafts", req.vars as Record<string, unknown>);
    const url = await resumeWithAnswer(userId, { ...req, resume: { action: "drafts.generate", args: { input: INPUT, opts: {} } } }, answer);
    expect(decodeURIComponent(url)).toMatch(/^\/drafts\/batch\//);
    expect(await prisma.postDraft.count()).toBe(5);
  });

  it("asks again with feedback when the pasted answer does not pass the checks", async () => {
    const userId = await setupUser();
    const id = await pending(generateDraftBatch(userId, INPUT));
    const req = await prisma.aiRequest.findUniqueOrThrow({ where: { id } });
    const resume = { action: "drafts.generate", args: { input: INPUT, opts: {} } };
    // 形は合っているが、5パターンそろっていない回答
    const answer = runMockTask("post-drafts", req.vars as Record<string, unknown>) as { drafts: unknown[] };
    const url = await resumeWithAnswer(userId, { ...req, resume }, { drafts: answer.drafts.slice(0, 2) });
    expect(url).toMatch(/^\/ai\//);
    const next = await prisma.aiRequest.findUniqueOrThrow({ where: { id: url.split("/ai/")[1] } });
    expect(next.feedback).toBeTruthy();
    expect(next.prompt).toContain("前回の出力の問題点");
    expect(next.resume).toEqual(resume);
    expect(await prisma.postDraft.count()).toBe(0);
  });

  it("classifies own posts with rules during the daily import (no AI)", async () => {
    const userId = await setupUser();
    const r = await syncAccount(userId, new Date());
    expect(r.classified).toBeGreaterThan(0);
    const posts = await prisma.ownPost.findMany();
    expect(posts.every((p) => p.pattern && p.patternSource === "rule" && p.patternReason)).toBe(true);
    expect(await prisma.aiRequest.count()).toBe(0);
  });

  it("weekly job reminds the user once a week instead of creating the report", async () => {
    const userId = await setupUser();
    const now = new Date();
    expect((await runWeeklyReports(now)).created).toBe(1);
    expect((await runWeeklyReports(now)).skipped).toBe(1);
    expect(await prisma.improvementReport.count()).toBe(0);
    const n = await prisma.notification.findMany({ where: { userId, kind: "weekly_report" } });
    expect(n).toHaveLength(1);
    expect(n[0].link).toBe("/reports");
  });
});

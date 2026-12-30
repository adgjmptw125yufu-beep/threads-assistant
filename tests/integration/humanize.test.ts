import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
import { prisma } from "@/lib/db";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { resetMockStore } from "@/lib/threads/mock-client";
import { setAiProviderOverride } from "@/lib/ai/provider";
import { AiManualPending } from "@/lib/ai/manual";
import { runMockTask } from "@/lib/ai/mock";
import { humanizeBatch, revertNatural } from "@/lib/drafts/humanize";
import { addDays, generateWeekPlan, scheduleWeekPlan } from "@/lib/drafts/week";
import { formatTz } from "@/lib/time";
import { resumeWithAnswer } from "@/server/ai-resume";

async function reset() {
  await prisma.user.deleteMany();
  resetMockStore();
}
beforeEach(reset);
afterEach(() => setAiProviderOverride(null));
afterAll(async () => {
  await reset();
  await prisma.$disconnect();
});

async function setup() {
  const userId = await connectAccountFromCode("mock-code");
  await prisma.conceptProfile.create({ data: { userId, target: "会社員", what: "肩のケア", strengths: "", tone: "やさしく", ngWords: [] } });
  const id = await generateWeekPlan(userId, { startDate: addDays(formatTz(new Date(), "Asia/Tokyo", "yyyy-MM-dd"), 2), time: "07:30", offerCount: 1, offer: "個別相談" });
  const list = () => prisma.postDraft.findMany({ where: { batchId: id }, include: { schedule: true }, orderBy: { planDay: "asc" } });
  return { userId, id, list };
}

it("まとめて直すと予約が外れ、日時はそのままで予約し直せる。公開済みの投稿は変えない", async () => {
  const { userId, id, list } = await setup();
  await scheduleWeekPlan(userId, id);
  const before = await list();
  await prisma.postDraft.update({ where: { id: before[0].id }, data: { status: "published" } });
  await prisma.scheduledPost.update({ where: { draftId: before[0].id }, data: { status: "published" } });
  // 3日目は、自分で時刻を変えて予約していた
  const moved = new Date(before[2].schedule!.runAt.getTime() + 3600_000);
  await prisma.scheduledPost.update({ where: { draftId: before[2].id }, data: { runAt: moved } });

  expect(await humanizeBatch(userId, id)).toEqual({ changed: 6, unscheduled: 6 });
  const after = await list();
  expect(after[0].body).toBe(before[0].body);
  for (let i = 1; i < 7; i++) {
    expect(after[i].body).not.toBe(before[i].body);
    expect(after[i].hook).toBe(after[i].body.split("\n")[0]);
    expect(after[i]).toMatchObject({ status: "draft", ctaType: before[i].ctaType, aim: before[i].aim });
    expect(after[i].schedule!.status).toBe("canceled");
  }
  await scheduleWeekPlan(userId, id);
  expect((await list())[2].schedule).toMatchObject({ status: "scheduled", runAt: moved });
});

it("直す前に戻せる。直したあと自分で書き換えた投稿は戻さない", async () => {
  const { userId, id, list } = await setup();
  const before = await list();
  await humanizeBatch(userId, id);
  await prisma.postDraft.update({ where: { id: before[1].id }, data: { body: "自分で書いた文" } });
  expect(await revertNatural(userId, id)).toBe(6);
  const after = await list();
  expect(after[0].body).toBe(before[0].body);
  expect(after[1].body).toBe("自分で書いた文");
  expect(await revertNatural(userId, id)).toBe(0);
});

it("コピー＆貼り付け: 依頼しただけでは何も変わらず、足りない回答は作り直しを頼む", async () => {
  const { userId, id, list } = await setup();
  await scheduleWeekPlan(userId, id);
  const before = await list();
  setAiProviderOverride("manual");
  const e = await humanizeBatch(userId, id).catch((x) => x);
  expect(e).toBeInstanceOf(AiManualPending);
  expect((await list()).map((d) => [d.body, d.status])).toEqual(before.map((d) => [d.body, "scheduled"]));
  const req = await prisma.aiRequest.findUniqueOrThrow({ where: { id: e.requestId } });
  const resume = { action: "drafts.humanize", args: { batchId: id, back: `/drafts/week/${id}` } };
  const answer = runMockTask("post-humanize", req.vars as Record<string, unknown>) as { posts: unknown[] };
  expect(await resumeWithAnswer(userId, { ...req, resume }, { posts: answer.posts.slice(1) })).toMatch(/^\/ai\//);
  expect((await list())[1].body).toBe(before[1].body);
  expect(await resumeWithAnswer(userId, { ...req, resume }, answer)).toBe(`/drafts/week/${id}?natural=7&unscheduled=7`);
});

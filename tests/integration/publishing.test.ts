import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { mockStore, resetMockStore } from "@/lib/threads/mock-client";
import { MAX_RETRIES, runPublishJob, STALE_LOCK_MS, type PublisherDeps } from "@/lib/publishing/publisher";
import { cancelSchedule, retrySchedule, ScheduleError, scheduleDraft } from "@/lib/publishing/schedule";
import { generateDraftBatch } from "@/lib/drafts/service";

const MIN = 60_000;
const T0 = new Date("2026-12-08T03:00:00Z");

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

const deps = (now: Date): PublisherDeps => ({ now: () => now, sleep: async () => {}, pollIntervalMs: 1, maxWaitMs: 3 });

async function setupUser() {
  const userId = await connectAccountFromCode("mock-code");
  await prisma.conceptProfile.create({
    data: { userId, target: "デスクワークの30代", what: "肩こり改善のセルフケア", strengths: "整体師10年", tone: "やさしく", ngWords: ["激安"] },
  });
  return userId;
}

async function makeDraft(userId: string, body: string, continuation: string[] = []) {
  return prisma.postDraft.create({
    data: {
      userId,
      pattern: "howto",
      theme: "テスト",
      hook: body.split("\n")[0],
      body: `${body}\n\n① 肩を回す\n② 1分だけ\n③ 丸をつける\n\n保存しておいてくださいね。`,
      continuation,
      ctaType: "save",
      ctaStrength: "小",
      ctaText: "保存しておいてくださいね",
    },
  });
}

/** 予約を作って runAt を指定時刻にする（scheduleDraft は「今から1分後以降」しか受け付けないため） */
async function scheduleAt(userId: string, draftId: string, runAt: Date) {
  const sp = await scheduleDraft(userId, draftId, new Date(T0.getTime() + 10 * MIN), T0);
  return prisma.scheduledPost.update({ where: { id: sp.id }, data: { runAt } });
}

const status = async (id: string) => (await prisma.scheduledPost.findUniqueOrThrow({ where: { id } })).status;

describe("scheduled publishing (M2 acceptance: once, on time)", () => {
  it("does not publish before runAt, publishes once after it, and records an OwnPost", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ");
    const sp = await scheduleAt(userId, d.id, new Date(T0.getTime() + 30 * MIN));

    const early = await runPublishJob({}, deps(new Date(T0.getTime() + 29 * MIN)));
    expect(early.published).toBe(0);
    expect(mockStore().published).toHaveLength(0);

    const due = await runPublishJob({}, deps(new Date(T0.getTime() + 30 * MIN)));
    expect(due.published).toBe(1);
    expect(mockStore().published).toHaveLength(1);
    expect(await status(sp.id)).toBe("published");
    expect((await prisma.postDraft.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("published");
    const own = await prisma.ownPost.findFirstOrThrow({});
    expect(own).toMatchObject({ pattern: "howto", patternSource: "schedule", fromSchedule: true });

    // 何度ジョブが動いても二重投稿しない
    await runPublishJob({ scheduleId: sp.id }, deps(new Date(T0.getTime() + 31 * MIN)));
    await runPublishJob({}, deps(new Date(T0.getTime() + 60 * MIN)));
    expect(mockStore().published).toHaveLength(1);
  });

  it("concurrent jobs publish exactly once", async () => {
    const userId = await setupUser();
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const d = await makeDraft(userId, `肩こりのコツその${i + 1}を紹介します`);
      ids.push((await scheduleAt(userId, d.id, T0)).id);
    }
    const now = new Date(T0.getTime() + MIN);
    const results = await Promise.all(Array.from({ length: 5 }, () => runPublishJob({}, deps(now))));
    expect(results.reduce((s, r) => s + r.published, 0)).toBe(4);
    expect(mockStore().published).toHaveLength(4);
    expect(new Set(mockStore().published.map((p) => p.text)).size).toBe(4);
    for (const id of ids) expect(await status(id)).toBe("published");
  });

  it("publishes continuations as a reply chain (reply_to_id)", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ", ["続き1: 詳しく説明します", "続き2: まとめです"]);
    const sp = await scheduleAt(userId, d.id, T0);
    await runPublishJob({}, deps(T0));
    const pub = mockStore().published;
    expect(pub).toHaveLength(3);
    expect(pub[0].replyToId).toBeUndefined();
    expect(pub[1].replyToId).toBe(pub[0].mediaId);
    expect(pub[2].replyToId).toBe(pub[1].mediaId);
    const row = await prisma.scheduledPost.findUniqueOrThrow({ where: { id: sp.id } });
    expect(row.mediaIds).toEqual(pub.map((p) => p.mediaId));
  });

  it("passes the AI label flag only when the user turned it on", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ");
    await prisma.postDraft.update({ where: { id: d.id }, data: { isMadeWithAi: true } });
    await scheduleAt(userId, d.id, T0);
    await runPublishJob({}, deps(T0));
    expect(mockStore().published[0].isMadeWithAi).toBe(true);
  });
});

describe("failures, retries and notifications", () => {
  it("retries a temporary error later and then succeeds", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりのコツ [mock:transient-once]");
    const sp = await scheduleAt(userId, d.id, T0);

    const r1 = await runPublishJob({}, deps(T0));
    expect(r1.retried).toBe(1);
    const row = await prisma.scheduledPost.findUniqueOrThrow({ where: { id: sp.id } });
    expect(row).toMatchObject({ status: "scheduled", attempts: 1, errorKind: "transient" });
    expect(row.nextAttemptAt!.getTime()).toBe(T0.getTime() + 2 * MIN);

    // 再試行時刻の前は何もしない
    expect((await runPublishJob({}, deps(new Date(T0.getTime() + MIN)))).claimed).toBe(0);
    const r2 = await runPublishJob({}, deps(new Date(T0.getTime() + 2 * MIN)));
    expect(r2.published).toBe(1);
    expect(mockStore().published).toHaveLength(1);
  });

  it("gives up after 3 retries and notifies the user", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりのコツ [mock:transient]");
    const sp = await scheduleAt(userId, d.id, T0);
    let now = T0;
    for (let i = 0; i <= MAX_RETRIES; i++) {
      await runPublishJob({}, deps(now));
      const row = await prisma.scheduledPost.findUniqueOrThrow({ where: { id: sp.id } });
      if (row.nextAttemptAt) now = row.nextAttemptAt;
    }
    const row = await prisma.scheduledPost.findUniqueOrThrow({ where: { id: sp.id } });
    expect(row).toMatchObject({ status: "failed", attempts: MAX_RETRIES + 1, errorKind: "transient" });
    expect((await prisma.postDraft.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("failed");
    const notes = await prisma.notification.findMany({ where: { userId } });
    expect(notes).toHaveLength(1);
    expect(notes[0].kind).toBe("publish_failed");
    expect(mockStore().published).toHaveLength(0);
  });

  it("fails immediately on a token error and asks to reconnect", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりのコツ [mock:token]");
    const sp = await scheduleAt(userId, d.id, T0);
    const r = await runPublishJob({}, deps(T0));
    expect(r.failed).toBe(1);
    expect(await status(sp.id)).toBe("failed");
    expect((await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } })).needsReauth).toBe(true);
    expect((await prisma.notification.findMany({ where: { userId } })).map((n) => n.kind).sort()).toEqual(["publish_failed", "reauth"]);
    // 再連携が必要な間は再実行できない
    await expect(retrySchedule(userId, sp.id, T0)).rejects.toBeInstanceOf(ScheduleError);
  });

  it("resumes a half-published thread without re-posting the parent", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ", ["続きです [mock:transient-once]"]);
    const sp = await scheduleAt(userId, d.id, T0);
    expect((await runPublishJob({}, deps(T0))).retried).toBe(1);
    expect(mockStore().published).toHaveLength(1); // 親だけ公開済み
    await runPublishJob({}, deps(new Date(T0.getTime() + 2 * MIN)));
    const pub = mockStore().published;
    expect(pub).toHaveLength(2);
    expect(pub[1].replyToId).toBe(pub[0].mediaId);
    expect(await status(sp.id)).toBe("published");
  });

  it("waits for containers that are still processing without counting an attempt", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりのコツ [mock:in-progress]");
    const sp = await scheduleAt(userId, d.id, T0);
    expect((await runPublishJob({}, deps(T0))).retried).toBe(1);
    const row = await prisma.scheduledPost.findUniqueOrThrow({ where: { id: sp.id } });
    expect(row).toMatchObject({ status: "scheduled", attempts: 0 });
    // 準備が終わったら、同じコンテナで公開する
    const [cid] = row.containerIds as string[];
    mockStore().containers.get(cid)!.status = "FINISHED";
    await runPublishJob({}, deps(row.nextAttemptAt!));
    expect(mockStore().published).toHaveLength(1);
    expect(mockStore().containers.size).toBe(1);
  });

  it("waits at least 15 minutes when the 24h posting limit is reached", async () => {
    const userId = await setupUser();
    mockStore().quotaTotal = 0;
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ");
    const sp = await scheduleAt(userId, d.id, T0);
    await runPublishJob({}, deps(T0));
    const row = await prisma.scheduledPost.findUniqueOrThrow({ where: { id: sp.id } });
    expect(row).toMatchObject({ status: "scheduled", errorKind: "rate_limit" });
    expect(row.nextAttemptAt!.getTime() - T0.getTime()).toBeGreaterThanOrEqual(15 * MIN);
  });

  it("recovers a job that crashed while publishing", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ");
    const sp = await scheduleAt(userId, d.id, T0);
    await prisma.scheduledPost.update({ where: { id: sp.id }, data: { status: "publishing", lockedAt: T0 } });
    expect((await runPublishJob({}, deps(new Date(T0.getTime() + MIN)))).claimed).toBe(0);
    const r = await runPublishJob({}, deps(new Date(T0.getTime() + STALE_LOCK_MS + MIN)));
    expect(r.recovered).toBe(1);
    expect(r.published).toBe(1);
  });
});

describe("scheduleDraft / cancel", () => {
  it("rejects past times and drafts that fail the checks", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ");
    await expect(scheduleDraft(userId, d.id, new Date(T0.getTime() - MIN), T0)).rejects.toThrow("1分以上あと");
    const bad = await makeDraft(userId, "激安！肩こりが絶対に治ります");
    await expect(scheduleDraft(userId, bad.id, new Date(T0.getTime() + 10 * MIN), T0)).rejects.toThrow("チェック");
  });

  it("cancels a schedule so it is never published", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ");
    const sp = await scheduleAt(userId, d.id, T0);
    await cancelSchedule(userId, sp.id);
    await runPublishJob({}, deps(new Date(T0.getTime() + MIN)));
    expect(mockStore().published).toHaveLength(0);
    expect((await prisma.postDraft.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("approved");
  });

  it("does not let another user touch the schedule", async () => {
    const userId = await setupUser();
    const d = await makeDraft(userId, "肩こりを楽にする3つのコツ");
    const sp = await scheduleAt(userId, d.id, T0);
    const other = await prisma.user.create({ data: {} });
    await expect(cancelSchedule(other.id, sp.id)).rejects.toThrow("見つかりません");
  });
});

describe("generateDraftBatch", () => {
  it("creates 5 drafts (one per pattern) with checks from one theme", async () => {
    const userId = await setupUser();
    const batchId = await generateDraftBatch(userId, { theme: "座り方で変わる肩こり", concern: "夕方に肩が重い", message: "座り方を変えるだけで楽になる" });
    const drafts = await prisma.postDraft.findMany({ where: { batchId } });
    expect(drafts.map((d) => d.pattern).sort()).toEqual(["empathy", "hook", "howto", "question", "story"]);
    for (const d of drafts) {
      expect(Array.isArray(d.checks)).toBe(true);
      expect(d.isMadeWithAi).toBe(false); // 初期値オフ
    }
    expect(await prisma.aiUsage.count({ where: { userId } })).toBe(1);
  });
});

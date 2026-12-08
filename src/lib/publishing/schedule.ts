import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hasFailures, runChecks } from "@/lib/checks";
import { getCheckContext } from "@/lib/drafts/service";
import type { PatternKey } from "@/lib/patterns";
import { cancelQueued, enqueuePublish } from "./queue";

export class ScheduleError extends Error {}

/** 予約の最短（今から1分後） */
export const MIN_LEAD_MS = 60_000;

/** 投稿案を承認して予約する（同じ投稿案の予約は1つだけ。取り消し・失敗後の予約し直しもここ） */
export async function scheduleDraft(userId: string, draftId: string, runAt: Date, now = new Date()) {
  if (Number.isNaN(runAt.getTime())) throw new ScheduleError("日時が正しくありません");
  if (runAt.getTime() < now.getTime() + MIN_LEAD_MS) throw new ScheduleError("予約は今から1分以上あとの日時にしてください");

  const draft = await prisma.postDraft.findFirst({ where: { id: draftId, userId }, include: { schedule: true } });
  if (!draft) throw new ScheduleError("投稿案が見つかりません");
  if (draft.status === "published") throw new ScheduleError("この投稿案は公開済みです");
  if (draft.schedule && (draft.schedule.status === "publishing" || draft.schedule.status === "published")) {
    throw new ScheduleError("公開処理中のため変更できません");
  }
  const account = await prisma.threadsAccount.findUnique({ where: { userId } });
  if (!account || !account.tokenCiphertext || account.needsReauth) throw new ScheduleError("Threadsとの連携が切れています。再連携してから予約してください");

  const checks = runChecks(
    { pattern: draft.pattern as PatternKey, body: draft.body, continuation: draft.continuation, ctaType: draft.ctaType, ctaStrength: draft.ctaStrength, ctaText: draft.ctaText },
    await getCheckContext(userId),
  );
  if (hasFailures(checks)) throw new ScheduleError("チェックで問題が見つかった投稿案は予約できません。編集画面で直してください");

  const keepProgress = draft.schedule?.mediaIds && Array.isArray(draft.schedule.mediaIds) && draft.schedule.mediaIds.length > 0;
  await cancelQueued(draft.schedule?.queueMessageId);
  const base = {
    runAt,
    status: "scheduled" as const,
    attempts: 0,
    nextAttemptAt: null,
    lockedAt: null,
    lastError: null,
    errorKind: null,
    queueMessageId: null,
  };
  const sp = await prisma.$transaction(async (tx) => {
    await tx.postDraft.update({ where: { id: draft.id }, data: { status: "scheduled", checks: checks as unknown as Prisma.InputJsonValue } });
    return tx.scheduledPost.upsert({
      where: { draftId: draft.id },
      create: { draftId: draft.id, userId, ...base },
      update: keepProgress ? base : { ...base, containerIds: Prisma.DbNull, mediaIds: Prisma.DbNull },
    });
  });
  const messageId = await enqueuePublish(sp.id, runAt);
  if (messageId) await prisma.scheduledPost.update({ where: { id: sp.id }, data: { queueMessageId: messageId } });
  return sp;
}

/** 予約を取り消す（公開処理が始まる前だけ） */
export async function cancelSchedule(userId: string, scheduleId: string) {
  const sp = await prisma.scheduledPost.findFirst({ where: { id: scheduleId, userId } });
  if (!sp) throw new ScheduleError("予約が見つかりません");
  const res = await prisma.scheduledPost.updateMany({
    where: { id: sp.id, status: { in: ["scheduled", "failed"] } },
    data: { status: "canceled", nextAttemptAt: null },
  });
  if (res.count === 0) throw new ScheduleError("公開処理中または公開済みのため取り消せません");
  await prisma.postDraft.update({ where: { id: sp.draftId }, data: { status: "approved" } });
  await cancelQueued(sp.queueMessageId);
}

/** 失敗した予約を今すぐ再実行する（途中まで公開済みなら続きから） */
export async function retrySchedule(userId: string, scheduleId: string, now = new Date()) {
  const sp = await prisma.scheduledPost.findFirst({ where: { id: scheduleId, userId } });
  if (!sp) throw new ScheduleError("予約が見つかりません");
  if (sp.status !== "failed") throw new ScheduleError("失敗した予約だけ再実行できます");
  const account = await prisma.threadsAccount.findUnique({ where: { userId } });
  if (!account || !account.tokenCiphertext || account.needsReauth) throw new ScheduleError("Threadsとの連携が切れています。再連携してから再実行してください");
  await prisma.$transaction([
    prisma.scheduledPost.update({
      where: { id: sp.id },
      data: { status: "scheduled", runAt: now, attempts: 0, nextAttemptAt: null, lockedAt: null, lastError: null, errorKind: null },
    }),
    prisma.postDraft.update({ where: { id: sp.draftId }, data: { status: "scheduled" } }),
  ]);
  const messageId = await enqueuePublish(sp.id, now);
  if (messageId) await prisma.scheduledPost.update({ where: { id: sp.id }, data: { queueMessageId: messageId } });
}

import { Prisma, type PostDraft, type ScheduledPost } from "@prisma/client";
import { prisma } from "@/lib/db";
import { redactSecrets } from "@/lib/crypto";
import { errorKindLabel, ThreadsApiError, threadsClient, type ThreadsErrorKind } from "@/lib/threads";
import { getAccessToken, markNeedsReauthIfNeeded } from "@/lib/threads/tokens";
import { THREADS_TEXT_LIMIT, threadsLength } from "@/lib/checks/text";
import { notify } from "@/lib/notify";
import { enqueuePublish } from "./queue";

/**
 * 予約投稿の公開処理（仕様 6.3）。
 *
 * 1. 予約時刻を過ぎた scheduled を、FOR UPDATE SKIP LOCKED で1件ずつ取り合い、status=publishing にする
 *    → 同じ予約を2つのジョブが同時に処理することはない
 * 2. 残り枠の確認 → コンテナ作成（IDはすぐ保存）→ FINISHED を確認 → 公開（media_id はすぐ保存）
 *    → 続きがあれば reply_to_id を付けて順番に投稿
 *    → 途中で止まっても、保存済みのコンテナ・投稿は作り直さない（同じ creation_id の公開は二重にならない）
 * 3. 失敗: 一時的なエラー・上限は最大3回まで間隔をあけて再試行。トークン・権限・入力のエラーはすぐ failed
 */
export const MAX_RETRIES = 3;
/** 再試行の間隔（1回目・2回目・3回目） */
export const RETRY_BACKOFF_MS = [2 * 60_000, 5 * 60_000, 15 * 60_000];
/** 上限超えのときは最低この時間あける */
export const RATE_LIMIT_MIN_BACKOFF_MS = 15 * 60_000;
/** publishing のまま止まったものを回収するまでの時間 */
export const STALE_LOCK_MS = 10 * 60_000;
/** コンテナが準備中のとき、次に試すまでの時間 */
export const NOT_READY_DELAY_MS = 60_000;

export interface PublisherDeps {
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** コンテナの状態を確認する間隔と、待つ最大時間 */
  pollIntervalMs?: number;
  maxWaitMs?: number;
}

class NotReadyError extends Error {}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function resolveDeps(d: PublisherDeps = {}) {
  return {
    now: d.now ?? (() => new Date()),
    sleep: d.sleep ?? defaultSleep,
    pollIntervalMs: d.pollIntervalMs ?? 5_000,
    maxWaitMs: d.maxWaitMs ?? 30_000,
  };
}

/** 予約時刻を過ぎたものを取り合ってロックする */
export async function claimDue(now: Date, opts: { scheduleId?: string; limit?: number } = {}): Promise<string[]> {
  const onlyId = opts.scheduleId ? Prisma.sql`AND id = ${opts.scheduleId}` : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "ScheduledPost"
       SET status = 'publishing', "lockedAt" = ${now}, "updatedAt" = ${now}
     WHERE id IN (
       SELECT id FROM "ScheduledPost"
        WHERE status = 'scheduled'
          AND "runAt" <= ${now}
          AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= ${now})
          ${onlyId}
        ORDER BY "runAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${opts.limit ?? 10}
     )
    RETURNING id`;
  return rows.map((r) => r.id);
}

/** publishing のまま長く止まっているもの（処理中にプロセスが落ちた等）を scheduled に戻す */
export async function recoverStale(now: Date): Promise<number> {
  const res = await prisma.scheduledPost.updateMany({
    where: { status: "publishing", lockedAt: { lt: new Date(now.getTime() - STALE_LOCK_MS) } },
    data: { status: "scheduled", lockedAt: null },
  });
  return res.count;
}

function asIdList(v: Prisma.JsonValue | null): (string | null)[] {
  return Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : null)) : [];
}

async function waitUntilReady(token: string, containerId: string, deps: ReturnType<typeof resolveDeps>): Promise<"ready" | "expired"> {
  const client = threadsClient();
  let waited = 0;
  for (;;) {
    const { status, errorMessage } = await client.getContainerStatus(token, containerId);
    if (status === "FINISHED" || status === "PUBLISHED") return "ready";
    if (status === "EXPIRED") return "expired";
    if (status === "ERROR") throw new ThreadsApiError("validation", `Container error: ${errorMessage ?? "UNKNOWN"}`);
    if (waited >= deps.maxWaitMs) throw new NotReadyError("container is still IN_PROGRESS");
    await deps.sleep(deps.pollIntervalMs);
    waited += deps.pollIntervalMs;
  }
}

/** 1件の予約を公開する（claimDue でロック済みのものだけ） */
export async function processSchedule(scheduleId: string, depsIn?: PublisherDeps): Promise<"published" | "retry" | "failed" | "skipped"> {
  const deps = resolveDeps(depsIn);
  const sp = await prisma.scheduledPost.findUnique({ where: { id: scheduleId }, include: { draft: true } });
  if (!sp || sp.status !== "publishing") return "skipped";

  try {
    const { token, account } = await getAccessToken(sp.userId);
    const client = threadsClient();
    const parts = [sp.draft.body, ...sp.draft.continuation].map((t) => t.trim()).filter(Boolean);
    if (!parts.length) throw new ThreadsApiError("validation", "本文が空です");
    const tooLong = parts.findIndex((t) => threadsLength(t) > THREADS_TEXT_LIMIT);
    if (tooLong >= 0) throw new ThreadsApiError("validation", `${tooLong === 0 ? "本文" : `続き${tooLong}`}が500文字を超えています`);

    const containerIds = asIdList(sp.containerIds);
    const mediaIds = asIdList(sp.mediaIds);
    const save = () =>
      prisma.scheduledPost.update({
        where: { id: sp.id },
        data: { containerIds: containerIds as Prisma.InputJsonValue, mediaIds: mediaIds as Prisma.InputJsonValue },
      });

    // 残り枠の確認（親がまだなら投稿の枠、続きが残っていれば返信の枠）
    const limit = await client.getPublishingLimit(token, account.threadsUserId);
    if (!mediaIds[0] && limit.quotaUsage >= limit.quotaTotal) {
      throw new ThreadsApiError("rate_limit", `投稿の上限（24時間で${limit.quotaTotal}件）に達しています`);
    }
    const repliesLeft = parts.length - 1 - Math.max(0, mediaIds.filter(Boolean).length - 1);
    if (repliesLeft > 0 && limit.replyQuotaTotal != null && (limit.replyQuotaUsage ?? 0) + repliesLeft > limit.replyQuotaTotal) {
      throw new ThreadsApiError("rate_limit", `返信の上限（24時間で${limit.replyQuotaTotal}件）に達しています`);
    }

    for (let i = 0; i < parts.length; i++) {
      if (mediaIds[i]) continue;
      const replyToId = i > 0 ? mediaIds[i - 1] : undefined;
      if (i > 0 && !replyToId) throw new ThreadsApiError("transient", "親投稿の media_id がありません");

      for (let tries = 0; ; tries++) {
        let cid = containerIds[i];
        if (!cid) {
          cid = (
            await client.createTextContainer(token, account.threadsUserId, {
              text: parts[i],
              replyToId: replyToId ?? undefined,
              isMadeWithAi: sp.draft.isMadeWithAi,
            })
          ).id;
          containerIds[i] = cid;
          await save();
        }
        const state = await waitUntilReady(token, cid, deps);
        if (state === "expired") {
          // 24時間で失効したコンテナは作り直す（1回まで）
          containerIds[i] = null;
          await save();
          if (tries >= 1) throw new ThreadsApiError("transient", "コンテナが失効しました");
          continue;
        }
        const media = await client.publishContainer(token, account.threadsUserId, cid);
        mediaIds[i] = media.id;
        await save();
        break;
      }
    }

    const now = deps.now();
    await prisma.$transaction([
      prisma.scheduledPost.update({
        where: { id: sp.id },
        data: { status: "published", publishedAt: now, lockedAt: null, lastError: null, errorKind: null, nextAttemptAt: null },
      }),
      prisma.postDraft.update({ where: { id: sp.draftId }, data: { status: "published" } }),
      prisma.ownPost.upsert({
        where: { mediaId: mediaIds[0]! },
        create: {
          accountId: account.id,
          mediaId: mediaIds[0]!,
          text: parts.join("\n\n"),
          postedAt: now,
          mediaType: "TEXT_POST",
          pattern: sp.draft.pattern,
          patternSource: "schedule",
          fromSchedule: true,
          draftId: sp.draftId,
        },
        update: { pattern: sp.draft.pattern, patternSource: "schedule", fromSchedule: true, draftId: sp.draftId },
      }),
    ]);
    return "published";
  } catch (err) {
    return handleFailure(sp, err, deps);
  }
}

async function handleFailure(
  sp: ScheduledPost & { draft: PostDraft },
  err: unknown,
  deps: ReturnType<typeof resolveDeps>,
): Promise<"retry" | "failed"> {
  const now = deps.now();
  const message = redactSecrets(err instanceof Error ? err.message : String(err)).slice(0, 500);
  const latest = await prisma.scheduledPost.findUniqueOrThrow({ where: { id: sp.id } });
  const partial = asIdList(latest.mediaIds).some(Boolean);

  // コンテナがまだ準備中: 試行回数に数えず、少しあとにもう一度
  if (err instanceof NotReadyError) {
    const next = new Date(now.getTime() + NOT_READY_DELAY_MS);
    await prisma.scheduledPost.update({
      where: { id: sp.id },
      data: { status: "scheduled", lockedAt: null, nextAttemptAt: next, lastError: "コンテナの準備を待っています", errorKind: "transient" },
    });
    await enqueuePublish(sp.id, next);
    return "retry";
  }

  const kind: ThreadsErrorKind = err instanceof ThreadsApiError ? err.kind : "transient";
  const attempts = sp.attempts + 1;
  const retryable = kind === "transient" || kind === "rate_limit";

  if (retryable && attempts <= MAX_RETRIES) {
    let delay = RETRY_BACKOFF_MS[attempts - 1] ?? RETRY_BACKOFF_MS[RETRY_BACKOFF_MS.length - 1];
    if (kind === "rate_limit") delay = Math.max(delay, RATE_LIMIT_MIN_BACKOFF_MS);
    const next = new Date(now.getTime() + delay);
    await prisma.scheduledPost.update({
      where: { id: sp.id },
      data: { status: "scheduled", lockedAt: null, attempts, nextAttemptAt: next, lastError: message, errorKind: kind },
    });
    await enqueuePublish(sp.id, next);
    return "retry";
  }

  await prisma.$transaction([
    prisma.scheduledPost.update({
      where: { id: sp.id },
      data: { status: "failed", lockedAt: null, attempts, nextAttemptAt: null, lastError: message, errorKind: kind },
    }),
    prisma.postDraft.update({ where: { id: sp.draftId }, data: { status: "failed" } }),
  ]);
  await markNeedsReauthIfNeeded(sp.userId, err);
  const hook = sp.draft.hook.slice(0, 30);
  await notify(
    sp.userId,
    "publish_failed",
    `予約投稿「${hook}」の公開に失敗しました。${partial ? "親投稿は公開済みで、続きの投稿で止まっています。" : ""}${errorKindLabel(kind)}`,
    "/schedule?view=list",
  );
  return "failed";
}

export interface PublishJobResult {
  recovered: number;
  claimed: number;
  published: number;
  retried: number;
  failed: number;
}

/** ジョブの入口: 止まったものを回収し、期限の来た予約を順に処理する（何度呼んでも安全） */
export async function runPublishJob(opts: { scheduleId?: string; limit?: number } = {}, depsIn?: PublisherDeps): Promise<PublishJobResult> {
  const deps = resolveDeps(depsIn);
  const now = deps.now();
  const result: PublishJobResult = { recovered: await recoverStale(now), claimed: 0, published: 0, retried: 0, failed: 0 };
  const ids = [
    ...(opts.scheduleId ? await claimDue(now, { scheduleId: opts.scheduleId, limit: 1 }) : []),
    ...(await claimDue(now, { limit: opts.limit ?? 10 })),
  ];
  result.claimed = ids.length;
  for (const id of ids) {
    const r = await processSchedule(id, depsIn);
    if (r === "published") result.published++;
    else if (r === "retry") result.retried++;
    else if (r === "failed") result.failed++;
  }
  return result;
}

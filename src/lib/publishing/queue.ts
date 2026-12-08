import { Client } from "@upstash/qstash";
import { env } from "@/lib/env";

/**
 * 予約時刻に /api/jobs/publish を呼ぶ遅延メッセージを QStash に入れる。
 * QSTASH_TOKEN がない環境（ローカル開発・テスト）では何もしない（見回りジョブ・開発用ランナーで処理される）。
 */
function qstash(): Client | null {
  const token = env().QSTASH_TOKEN;
  return token ? new Client({ token }) : null;
}

export async function enqueuePublish(scheduleId: string, runAt: Date): Promise<string | null> {
  const client = qstash();
  if (!client) return null;
  try {
    const res = await client.publishJSON({
      url: `${env().APP_URL}/api/jobs/publish`,
      body: { scheduleId },
      notBefore: Math.max(Math.floor(runAt.getTime() / 1000), Math.floor(Date.now() / 1000)),
      // 同じ予約・同じ時刻の重複を防ぐ
      deduplicationId: `publish-${scheduleId}-${runAt.getTime()}`,
      retries: 3,
    });
    return "messageId" in res ? (res.messageId as string) : null;
  } catch (e) {
    // 失敗しても15分ごとの見回りで処理されるので、予約自体は続ける
    console.error("[queue] enqueue failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function cancelQueued(messageId: string | null | undefined) {
  const client = qstash();
  if (!client || !messageId) return;
  try {
    await client.messages.cancel(messageId);
  } catch {
    // 配信済み・存在しない場合は無視（公開処理側で状態を見て何もしない）
  }
}

import { Receiver } from "@upstash/qstash";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";

/**
 * ジョブ用エンドポイントの認証。
 * - QStash からの呼び出し: `Upstash-Signature` を検証
 * - 手動・開発用ランナー: `Authorization: Bearer <CRON_SECRET>`
 * 戻り値: 認証できたら検証済みのリクエスト本文、できなければ null
 */
export async function verifyJobRequest(req: Request): Promise<{ body: string } | null> {
  const e = env();
  const body = await req.text();

  const auth = req.headers.get("authorization");
  if (e.CRON_SECRET && auth?.startsWith("Bearer ")) {
    const given = Buffer.from(auth.slice(7));
    const expected = Buffer.from(e.CRON_SECRET);
    if (safeEqual(given, expected)) return { body };
  }

  const signature = req.headers.get("upstash-signature");
  if (signature && e.QSTASH_CURRENT_SIGNING_KEY && e.QSTASH_NEXT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: e.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: e.QSTASH_NEXT_SIGNING_KEY,
    });
    try {
      const ok = await receiver.verify({ signature, body, url: req.url });
      if (ok) return { body };
    } catch {
      return null;
    }
  }
  return null;
}

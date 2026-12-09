import { NextResponse } from "next/server";
import { verifyJobRequest } from "@/lib/jobs/auth";
import { runInsightsJob } from "@/lib/insights/sync";
import { purgeExpiredCache } from "@/lib/research/api-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * 自分の投稿とインサイトの取り込みジョブ。
 * - 本文なし／{"scope":"daily"}: 1日1回。新しい投稿・直近30日の指標・フォロワー数・AIでのパターン分類
 *   あわせて、期限切れの検索キャッシュ（24時間）を消す
 * - {"scope":"checkpoints"}: 1時間ごと。公開の1時間後・24時間後・7日後の指標
 */
export async function POST(req: Request) {
  const verified = await verifyJobRequest(req);
  if (!verified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let scope: "daily" | "checkpoints" = "daily";
  try {
    const body = verified.body ? (JSON.parse(verified.body) as { scope?: unknown }) : {};
    if (body.scope === "checkpoints") scope = "checkpoints";
  } catch {
    // 本文なしは daily
  }
  const result = await runInsightsJob(scope);
  const purgedCache = scope === "daily" ? await purgeExpiredCache() : 0;
  return NextResponse.json({ ...result, purgedCache });
}

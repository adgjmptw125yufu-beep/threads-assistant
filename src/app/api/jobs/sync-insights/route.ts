import { NextResponse } from "next/server";
import { verifyJobRequest } from "@/lib/jobs/auth";
import { runInsightsJob } from "@/lib/insights/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * 自分の投稿とインサイトの取り込みジョブ。
 * - 本文なし／{"scope":"daily"}: 1日1回。新しい投稿・直近30日の指標・フォロワー数・AIでのパターン分類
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
  return NextResponse.json(await runInsightsJob(scope));
}

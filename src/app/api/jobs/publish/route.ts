import { NextResponse } from "next/server";
import { verifyJobRequest } from "@/lib/jobs/auth";
import { runPublishJob } from "@/lib/publishing/publisher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// コンテナの準備待ち（最大30秒）＋ 続きの投稿があるため長めにとる
export const maxDuration = 300;

/**
 * 予約投稿の公開ジョブ。
 * - QStash の遅延メッセージ: { scheduleId } 付きで予約時刻に届く
 * - 見回り（15分ごと）・開発用ランナー: 本文なしで、期限の来たものをまとめて処理
 * 同じ予約は二重に処理されない（DBのロック）ので、何度呼んでも安全。
 */
export async function POST(req: Request) {
  const verified = await verifyJobRequest(req);
  if (!verified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let scheduleId: string | undefined;
  try {
    const body = verified.body ? (JSON.parse(verified.body) as { scheduleId?: unknown }) : {};
    if (typeof body.scheduleId === "string") scheduleId = body.scheduleId;
  } catch {
    // 本文なし・不正な本文は見回りとして扱う
  }
  const result = await runPublishJob({ scheduleId });
  return NextResponse.json(result);
}

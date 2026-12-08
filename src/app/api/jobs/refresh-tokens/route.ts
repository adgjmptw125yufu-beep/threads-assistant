import { NextResponse } from "next/server";
import { verifyJobRequest } from "@/lib/jobs/auth";
import { refreshExpiringTokens } from "@/lib/threads/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** トークン自動更新ジョブ（QStash のスケジュールで1日1回。何度呼んでも安全） */
export async function POST(req: Request) {
  if (!(await verifyJobRequest(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const result = await refreshExpiringTokens();
  return NextResponse.json(result);
}

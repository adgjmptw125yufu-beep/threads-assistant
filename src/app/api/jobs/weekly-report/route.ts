import { NextResponse } from "next/server";
import { verifyJobRequest } from "@/lib/jobs/auth";
import { runWeeklyReports } from "@/lib/insights/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 週1回の改善レポート（同じ週のレポートがあれば作らないので、何度呼んでも安全） */
export async function POST(req: Request) {
  const verified = await verifyJobRequest(req);
  if (!verified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await runWeeklyReports());
}

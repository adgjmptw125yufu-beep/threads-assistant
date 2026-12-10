import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db";
import { runMockTask } from "@/lib/ai/mock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** E2Eテスト専用: 依頼に対する「claude.ai の回答」の代わりを返す（モックのAIで作る）。本番では常に 404 */
export async function GET(req: Request) {
  if (env().THREADS_API_MODE !== "mock" || process.env.E2E_TEST_HOOKS !== "1") return new NextResponse(null, { status: 404 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const r = await prisma.aiRequest.findUnique({ where: { id } });
  if (!r) return new NextResponse(null, { status: 404 });
  const value = runMockTask(r.task, r.vars as Record<string, unknown>);
  return new NextResponse("ここに答えを出します。\n\n```json\n" + JSON.stringify(value, null, 2) + "\n```\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}

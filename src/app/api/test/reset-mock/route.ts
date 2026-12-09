import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { resetMockStore } from "@/lib/threads/mock-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * E2Eテスト専用: モックの Threads API の状態（公開済みの投稿など）を消す。
 * THREADS_API_MODE=mock かつ E2E_TEST_HOOKS=1 のときだけ動く。本番では常に 404。
 */
export async function POST() {
  if (env().THREADS_API_MODE !== "mock" || process.env.E2E_TEST_HOOKS !== "1") return new NextResponse(null, { status: 404 });
  resetMockStore();
  return NextResponse.json({ ok: true });
}

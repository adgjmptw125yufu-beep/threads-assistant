import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { setAiProviderOverride, type AiProvider } from "@/lib/ai/provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** E2Eテスト専用: AIの使い方（mock / manual）を切り替える。本番では常に 404 */
export async function POST(req: Request) {
  if (env().THREADS_API_MODE !== "mock" || process.env.E2E_TEST_HOOKS !== "1") return new NextResponse(null, { status: 404 });
  const { provider } = (await req.json().catch(() => ({}))) as { provider?: string };
  if (provider !== "mock" && provider !== "manual") return NextResponse.json({ error: "provider must be mock or manual" }, { status: 400 });
  setAiProviderOverride(provider as AiProvider);
  return NextResponse.json({ ok: true });
}

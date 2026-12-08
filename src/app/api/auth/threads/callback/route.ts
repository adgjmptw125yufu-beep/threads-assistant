import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { createSession } from "@/lib/auth/session";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { ThreadsApiError } from "@/lib/threads";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

function fail(reason: string) {
  return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(reason)}`, env().APP_URL));
}

/** 認可後のコールバック: コード → 短期 → 長期トークン → 暗号化して保存 → セッション発行 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const store = await cookies();
  const expectedState = store.get("ta_oauth_state")?.value;
  store.delete("ta_oauth_state");

  if (params.get("error")) return fail("denied");
  const code = params.get("code")?.replace(/#_$/, "");
  const state = params.get("state");
  if (!code || !state || !expectedState || state !== expectedState) return fail("state");

  try {
    const userId = await connectAccountFromCode(code);
    await createSession(userId);
    const concept = await prisma.conceptProfile.findUnique({ where: { userId } });
    return NextResponse.redirect(new URL(concept ? "/dashboard" : "/onboarding/concept", env().APP_URL));
  } catch (e) {
    const kind = e instanceof ThreadsApiError ? e.kind : "unknown";
    console.error("[oauth] callback failed:", kind, e instanceof Error ? e.message : "");
    return fail(kind);
  }
}

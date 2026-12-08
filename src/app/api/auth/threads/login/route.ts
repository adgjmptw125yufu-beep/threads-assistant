import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomToken } from "@/lib/crypto";
import { threadsClient } from "@/lib/threads";

export const runtime = "nodejs";

/** 「Threadsでログイン」: CSRF対策の state を cookie に入れて認可画面へ送る */
export async function GET() {
  const state = randomToken(16);
  const store = await cookies();
  store.set("ta_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 10 * 60,
  });
  return NextResponse.redirect(threadsClient().buildAuthorizeUrl(state));
}

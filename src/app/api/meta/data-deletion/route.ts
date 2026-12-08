import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { parseSignedRequest } from "@/lib/meta/signed-request";
import { deleteAllUserData } from "@/lib/account-deletion";

export const runtime = "nodejs";

/**
 * Meta の「データ削除リクエストURL」。
 * データを削除し、Meta 指定の形式 { url, confirmation_code } で返す。
 */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const signed = form?.get("signed_request");
  const data = typeof signed === "string" ? parseSignedRequest(signed, env().THREADS_APP_SECRET) : null;
  if (!data) return NextResponse.json({ error: "invalid signed_request" }, { status: 400 });
  const code = await deleteAllUserData(data.user_id);
  return NextResponse.json({
    url: `${env().APP_URL}/deletion-status?code=${encodeURIComponent(code)}`,
    confirmation_code: code,
  });
}

import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { parseSignedRequest } from "@/lib/meta/signed-request";
import { revokeConnection } from "@/lib/account-deletion";

export const runtime = "nodejs";

/** Meta の「認可解除コールバックURL」: ユーザーがアプリの連携を外したらトークンを消す */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const signed = form?.get("signed_request");
  const data = typeof signed === "string" ? parseSignedRequest(signed, env().THREADS_APP_SECRET) : null;
  if (!data) return NextResponse.json({ error: "invalid signed_request" }, { status: 400 });
  await revokeConnection(data.user_id);
  return NextResponse.json({ ok: true });
}

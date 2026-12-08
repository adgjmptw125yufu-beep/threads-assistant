import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { hmacSha256, safeEqual } from "@/lib/crypto";
import { prisma } from "@/lib/db";

/**
 * 署名付きcookieによるシンプルなセッション。
 * 値: base64url(JSON{uid, exp}) + "." + base64url(HMAC-SHA256)
 */
export const SESSION_COOKIE = "ta_session";
const MAX_AGE_SEC = 30 * 24 * 60 * 60;

interface SessionPayload {
  uid: string;
  exp: number; // unix seconds
}

export function signSession(payload: SessionPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = hmacSha256(body, secret).toString("base64url");
  return `${body}.${sig}`;
}

export function verifySession(value: string | undefined, secret: string, now = Date.now()): SessionPayload | null {
  if (!value) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  const expected = hmacSha256(body, secret);
  if (!safeEqual(expected, Buffer.from(sig, "base64url"))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (typeof payload.uid !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp * 1000 < now) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function createSession(userId: string) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC;
  const store = await cookies();
  store.set(SESSION_COOKIE, signSession({ uid: userId, exp }, env().SESSION_SECRET), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SEC,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function getSessionUserId(): Promise<string | null> {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value, env().SESSION_SECRET)?.uid ?? null;
}

/** ログイン必須のページ・アクションで使う。ユーザーと連携アカウントを返す */
export async function requireUser() {
  const uid = await getSessionUserId();
  if (!uid) redirect("/login");
  const user = await prisma.user.findUnique({
    where: { id: uid },
    include: { account: true, concept: true },
  });
  if (!user) redirect("/login");
  return user;
}

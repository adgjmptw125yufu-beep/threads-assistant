import { hmacSha256, safeEqual } from "@/lib/crypto";

/**
 * Meta の signed_request（認可解除・データ削除コールバック）を検証して中身を返す。
 * 形式: <base64url(HMAC-SHA256(payload, app_secret))>.<base64url(JSON)>
 */
export interface SignedRequestPayload {
  algorithm: string;
  user_id: string;
  issued_at?: number;
  [k: string]: unknown;
}

export function parseSignedRequest(signedRequest: string, appSecret: string): SignedRequestPayload | null {
  if (!signedRequest || !appSecret) return null;
  const [encodedSig, payload] = signedRequest.split(".", 2);
  if (!encodedSig || !payload) return null;
  const expected = hmacSha256(payload, appSecret);
  if (!safeEqual(expected, Buffer.from(encodedSig, "base64url"))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SignedRequestPayload;
    if (String(data.algorithm).toUpperCase() !== "HMAC-SHA256") return null;
    if (data.user_id === undefined || data.user_id === null) return null;
    data.user_id = String(data.user_id);
    return data;
  } catch {
    return null;
  }
}

/** テスト・開発用に signed_request を作る */
export function buildSignedRequest(data: Record<string, unknown>, appSecret: string): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  const sig = hmacSha256(payload, appSecret).toString("base64url");
  return `${sig}.${payload}`;
}

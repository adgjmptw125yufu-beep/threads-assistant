import { createCipheriv, createDecipheriv, randomBytes, createHmac, timingSafeEqual } from "node:crypto";

/**
 * アクセストークンの暗号化（AES-256-GCM）。
 * 形式: `v1:<iv base64url>:<authTag base64url>:<ciphertext base64url>`
 * 鍵は 32 バイト（base64 または hex で TOKEN_ENC_KEY に設定）。
 */
const VERSION = "v1";

export function parseKey(raw: string): Buffer {
  const trimmed = raw.trim();
  let key: Buffer | null = null;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    key = Buffer.from(trimmed, "hex");
  } else {
    const b = Buffer.from(trimmed, "base64");
    if (b.length === 32) key = b;
  }
  if (!key || key.length !== 32) {
    throw new Error("TOKEN_ENC_KEY must be 32 bytes (base64 or 64-char hex)");
  }
  return key;
}

export function encryptSecret(plaintext: string, rawKey: string): string {
  const key = parseKey(rawKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(":");
}

export function decryptSecret(payload: string, rawKey: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error("Unsupported ciphertext format");
  }
  const key = parseKey(rawKey);
  const [, ivB, tagB, ctB] = parts;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB, "base64url"));
  const pt = Buffer.concat([decipher.update(Buffer.from(ctB, "base64url")), decipher.final()]);
  return pt.toString("utf8");
}

export function hmacSha256(data: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

export function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

/** ログやエラーメッセージからアクセストークンらしき値を伏せる */
export function redactSecrets(text: string): string {
  return text
    .replace(/(access_token=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(client_secret=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/("access_token"\s*:\s*")[^"]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._\-]+/g, "$1[REDACTED]");
}

import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, parseKey, redactSecrets } from "@/lib/crypto";

const KEY = Buffer.alloc(32, 1).toString("base64");

describe("AES-256-GCM token encryption", () => {
  it("round-trips a token", () => {
    const ct = encryptSecret("THAA-secret-token", KEY);
    expect(ct.startsWith("v1:")).toBe(true);
    expect(ct).not.toContain("THAA-secret-token");
    expect(decryptSecret(ct, KEY)).toBe("THAA-secret-token");
  });

  it("uses a fresh IV each time", () => {
    expect(encryptSecret("same", KEY)).not.toBe(encryptSecret("same", KEY));
  });

  it("rejects tampered ciphertext", () => {
    const ct = encryptSecret("token", KEY);
    const parts = ct.split(":");
    const data = Buffer.from(parts[3], "base64url");
    data[0] ^= 0xff;
    parts[3] = data.toString("base64url");
    expect(() => decryptSecret(parts.join(":"), KEY)).toThrow();
  });

  it("rejects a wrong key", () => {
    const ct = encryptSecret("token", KEY);
    expect(() => decryptSecret(ct, Buffer.alloc(32, 2).toString("base64"))).toThrow();
  });

  it("accepts hex keys and rejects short keys", () => {
    expect(parseKey("ab".repeat(32)).length).toBe(32);
    expect(() => parseKey("short")).toThrow(/32 bytes/);
  });
});

describe("redactSecrets", () => {
  it("hides tokens in urls, json and headers", () => {
    const s = redactSecrets('GET /me?access_token=abc123&x=1 {"access_token":"zzz"} Bearer qqq.www client_secret=sss');
    expect(s).not.toMatch(/abc123|zzz|qqq|sss/);
    expect(s).toContain("[REDACTED]");
  });
});

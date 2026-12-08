import { describe, expect, it } from "vitest";
import { signSession, verifySession } from "@/lib/auth/session";

const SECRET = "x".repeat(40);

describe("signed session cookie", () => {
  it("verifies a valid session", () => {
    const v = signSession({ uid: "u1", exp: Math.floor(Date.now() / 1000) + 60 }, SECRET);
    expect(verifySession(v, SECRET)?.uid).toBe("u1");
  });
  it("rejects expired sessions", () => {
    const v = signSession({ uid: "u1", exp: Math.floor(Date.now() / 1000) - 1 }, SECRET);
    expect(verifySession(v, SECRET)).toBeNull();
  });
  it("rejects a forged payload", () => {
    const v = signSession({ uid: "u1", exp: Math.floor(Date.now() / 1000) + 60 }, SECRET);
    const [, sig] = v.split(".");
    const forged = Buffer.from(JSON.stringify({ uid: "admin", exp: 9999999999 })).toString("base64url");
    expect(verifySession(`${forged}.${sig}`, SECRET)).toBeNull();
  });
  it("rejects garbage", () => {
    expect(verifySession(undefined, SECRET)).toBeNull();
    expect(verifySession("abc", SECRET)).toBeNull();
  });
});

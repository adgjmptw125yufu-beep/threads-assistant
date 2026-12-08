import { describe, expect, it } from "vitest";
import { classifyThreadsError } from "@/lib/threads/errors";

const e = (code: number, extra: Record<string, unknown> = {}) => ({ error: { message: "m", code, ...extra } });

describe("classifyThreadsError", () => {
  it("classifies rate limits", () => {
    expect(classifyThreadsError(400, e(4)).kind).toBe("rate_limit");
    expect(classifyThreadsError(400, e(17)).kind).toBe("rate_limit");
    expect(classifyThreadsError(429, null).kind).toBe("rate_limit");
  });
  it("classifies token errors", () => {
    const err = classifyThreadsError(400, e(190, { type: "OAuthException" }));
    expect(err.kind).toBe("token");
    expect(err.needsReauth).toBe(true);
    expect(err.retryable).toBe(false);
  });
  it("classifies permission errors", () => {
    expect(classifyThreadsError(400, e(10)).kind).toBe("permission");
    expect(classifyThreadsError(400, e(200)).kind).toBe("permission");
  });
  it("classifies transient errors", () => {
    expect(classifyThreadsError(500, e(1)).kind).toBe("transient");
    expect(classifyThreadsError(400, e(100, { is_transient: true })).kind).toBe("transient");
    expect(classifyThreadsError(503, null).retryable).toBe(true);
  });
  it("falls back to validation", () => {
    expect(classifyThreadsError(400, e(100)).kind).toBe("validation");
  });
  it("redacts tokens in messages", () => {
    const err = classifyThreadsError(400, { error: { code: 100, message: "bad access_token=SECRET123" } });
    expect(err.message).not.toContain("SECRET123");
  });
});

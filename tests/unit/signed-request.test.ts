import { describe, expect, it } from "vitest";
import { buildSignedRequest, parseSignedRequest } from "@/lib/meta/signed-request";

describe("Meta signed_request", () => {
  it("parses a valid request", () => {
    const sr = buildSignedRequest({ algorithm: "HMAC-SHA256", user_id: 123, issued_at: 1 }, "secret");
    expect(parseSignedRequest(sr, "secret")?.user_id).toBe("123");
  });
  it("rejects a bad signature", () => {
    const sr = buildSignedRequest({ algorithm: "HMAC-SHA256", user_id: "1" }, "other");
    expect(parseSignedRequest(sr, "secret")).toBeNull();
  });
  it("rejects unknown algorithms and junk", () => {
    expect(parseSignedRequest(buildSignedRequest({ algorithm: "none", user_id: "1" }, "s"), "s")).toBeNull();
    expect(parseSignedRequest("junk", "s")).toBeNull();
  });
});

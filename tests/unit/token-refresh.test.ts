import { describe, expect, it } from "vitest";
import { refreshDecision } from "@/lib/threads/tokens";

const H = 3600_000;
const D = 24 * H;
const now = new Date("2026-12-08T00:00:00Z");
const at = (ms: number) => new Date(now.getTime() + ms);

describe("refreshDecision (token auto-refresh rules)", () => {
  it("does nothing when expiry is far away", () => {
    expect(refreshDecision({ tokenIssuedAt: at(-30 * D), tokenExpiresAt: at(30 * D) }, now)).toBe("not_needed");
  });
  it("refreshes within 10 days of expiry when token is older than 24h", () => {
    expect(refreshDecision({ tokenIssuedAt: at(-55 * D), tokenExpiresAt: at(5 * D) }, now)).toBe("refresh");
    expect(refreshDecision({ tokenIssuedAt: at(-50 * D), tokenExpiresAt: at(10 * D) }, now)).toBe("refresh");
  });
  it("waits until the token is at least 24 hours old (official rule)", () => {
    expect(refreshDecision({ tokenIssuedAt: at(-23 * H), tokenExpiresAt: at(5 * D) }, now)).toBe("too_early");
  });
  it("reports expired tokens", () => {
    expect(refreshDecision({ tokenIssuedAt: at(-61 * D), tokenExpiresAt: at(-1) }, now)).toBe("expired");
  });
});

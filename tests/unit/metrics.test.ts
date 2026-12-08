import { describe, expect, it } from "vitest";
import { engagementRate, followerGrowth, hasEnoughViews, replyRate, spreadRate } from "@/lib/metrics";
import { nextOccurrence } from "@/lib/publishing/recommend";
import { formatInTimeZone } from "date-fns-tz";

const c = { views: 1000, likes: 50, replies: 10, reposts: 5, quotes: 5, shares: 3 };

describe("metrics formulas (spec 7.2)", () => {
  it("engagement rate = (likes + replies + reposts + quotes) / views", () => {
    expect(engagementRate(c)).toBeCloseTo(0.07);
  });
  it("reply rate = replies / views", () => {
    expect(replyRate(c)).toBeCloseTo(0.01);
  });
  it("spread rate = (reposts + quotes + shares) / views", () => {
    expect(spreadRate(c)).toBeCloseTo(0.013);
  });
  it("returns null when views is 0", () => {
    expect(engagementRate({ ...c, views: 0 })).toBeNull();
  });
  it("follower growth = last - first known value", () => {
    expect(followerGrowth([{ followersCount: 100 }, { followersCount: null }, { followersCount: 130 }])).toBe(30);
    expect(followerGrowth([{ followersCount: 100 }])).toBeNull();
  });
  it("flags posts with fewer than 100 views", () => {
    expect(hasEnoughViews({ views: 99 })).toBe(false);
    expect(hasEnoughViews({ views: 100 })).toBe(true);
  });
});

describe("nextOccurrence (recommended slots)", () => {
  it("returns the next 12:15 in Tokyo", () => {
    const now = new Date("2026-12-08T04:00:00Z"); // 13:00 JST
    const at = nextOccurrence(now, "Asia/Tokyo", 12, 15);
    expect(formatInTimeZone(at, "Asia/Tokyo", "yyyy-MM-dd HH:mm")).toBe("2026-12-09 12:15");
  });
  it("respects the weekday", () => {
    const now = new Date("2026-12-08T04:00:00Z"); // Tue
    const at = nextOccurrence(now, "Asia/Tokyo", 21, 0, 5); // Fri
    expect(formatInTimeZone(at, "Asia/Tokyo", "EEE HH:mm")).toBe("Fri 21:00");
  });
});

import { weekBalanceWarnings } from "@/lib/publishing/balance";
describe("weekBalanceWarnings", () => {
  it("is quiet with few posts or a good mix", () => {
    expect(weekBalanceWarnings(["hook", "hook"])).toEqual([]);
    expect(weekBalanceWarnings(["hook", "empathy", "question", "howto", "story"])).toEqual([]);
  });
  it("warns when one pattern dominates and lists missing ones", () => {
    const w = weekBalanceWarnings(["howto", "howto", "howto", "howto", "hook"]);
    expect(w[0]).toContain("有益ノウハウ型");
    expect(w[1]).toContain("共感型");
  });
});

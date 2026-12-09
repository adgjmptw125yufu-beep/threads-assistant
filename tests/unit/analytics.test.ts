import { describe, expect, it } from "vitest";
import { aggregate, bestSlots, hookAnalysis, hookFeatures, patternBreakdown, periodOverview, timingHeatmap, type AnalyzedPost } from "@/lib/insights/analytics";
import { buildMockHistory, mockInsightsFor } from "@/lib/threads/mock-history";
import { mockClassify } from "@/lib/ai/mock";
import { validateReport, type MetricsSummary } from "@/lib/insights/report";
import type { ReportOutput } from "@/lib/ai/schemas";

const D = 86_400_000;
const T = new Date("2026-12-01T00:00:00Z");
const m = (views: number, likes = 0, replies = 0, reposts = 0, quotes = 0, shares = 0) => ({ views, likes, replies, reposts, quotes, shares });
const post = (id: string, over: Partial<AnalyzedPost> = {}): AnalyzedPost => ({ id, text: "テスト投稿", postedAt: T, pattern: "howto", m: m(1000, 40, 5, 3, 2, 4), ...over });

describe("aggregate (pooled rates, views >= 100 only)", () => {
  it("pools counts of posts with enough views and ignores low-view posts for rates", () => {
    const a = aggregate([post("a", { m: m(1000, 50, 10, 5, 5, 10) }), post("b", { m: m(1000, 30, 10, 5, 5, 0) }), post("c", { m: m(50, 50, 50, 0, 0, 0) })]);
    expect(a.posts).toBe(3);
    expect(a.rated).toBe(2);
    expect(a.engagementRate).toBeCloseTo((50 + 10 + 5 + 5 + 30 + 10 + 5 + 5) / 2000);
    expect(a.replyRate).toBeCloseTo(20 / 2000);
    expect(a.spreadRate).toBeCloseTo((5 + 5 + 10 + 5 + 5 + 0) / 2000);
    // 平均表示回数は指標のある全投稿
    expect(a.avgViews).toBeCloseTo(2050 / 3);
  });
  it("returns nulls without data", () => {
    expect(aggregate([post("x", { m: null })])).toMatchObject({ posts: 1, rated: 0, engagementRate: null, avgViews: null });
  });
});

describe("periodOverview", () => {
  it("compares with the previous period of the same length and computes follower growth", () => {
    const posts = [post("now1", { postedAt: new Date(T.getTime() + 2 * D) }), post("now2", { postedAt: new Date(T.getTime() + 3 * D), m: m(3000, 90) }), post("prev", { postedAt: new Date(T.getTime() - 3 * D), m: m(1000, 10) })];
    const daily = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ date: new Date(T.getTime() + i * D), followersCount: 100 + i * 10 }));
    const ov = periodOverview(posts, daily, T, new Date(T.getTime() + 7 * D));
    expect(ov.current.posts).toBe(2);
    expect(ov.previous.posts).toBe(1);
    expect(ov.current.followerGrowth).toBe(70);
    expect(ov.current.followersEnd).toBe(170);
    expect(ov.change.posts).toBeCloseTo(1); // +100%
    expect(ov.change.avgViews).toBeCloseTo((2000 - 1000) / 1000);
  });
});

describe("patternBreakdown (goal metric per pattern)", () => {
  it("judges each pattern by its own goal metric", () => {
    const posts: AnalyzedPost[] = [
      ...[1, 2, 3].map((i) => post(`q${i}`, { pattern: "question", m: m(1000, 20, 40) })),
      ...[1, 2, 3].map((i) => post(`h${i}`, { pattern: "howto", m: m(1000, 20, 2, 10, 5, 20) })),
    ];
    const rows = patternBreakdown(posts, [], "Asia/Tokyo");
    const q = rows.find((r) => r.pattern === "question")!;
    const h = rows.find((r) => r.pattern === "howto")!;
    expect(q.posts).toBe(3);
    expect(q.goals).toEqual([expect.objectContaining({ metric: "replyRate", verdict: "good" })]);
    expect(h.goals).toEqual([expect.objectContaining({ metric: "spreadRate", verdict: "good" })]);
    expect(rows.find((r) => r.pattern === "story")!.goals.every((g) => g.verdict === "unknown")).toBe(true);
  });
  it("marks a pattern weak when its goal metric is below the overall value", () => {
    const posts: AnalyzedPost[] = [
      ...[1, 2, 3].map((i) => post(`e${i}`, { pattern: "empathy", m: m(1000, 50, 1) })),
      ...[1, 2, 3].map((i) => post(`q${i}`, { pattern: "question", m: m(1000, 20, 40) })),
    ];
    const e = patternBreakdown(posts, [], "Asia/Tokyo").find((r) => r.pattern === "empathy")!;
    expect(e.goals[0]).toMatchObject({ metric: "replyRate", verdict: "weak" });
  });
  it("uses follower change on the posting day for follower goals", () => {
    const day = (s: string) => new Date(`${s}T00:00:00Z`);
    const daily = [{ date: day("2026-12-01"), followersCount: 100 }, { date: day("2026-12-02"), followersCount: 130 }, { date: day("2026-12-03"), followersCount: 135 }];
    const posts = [post("s", { pattern: "story", postedAt: new Date("2026-12-01T12:00:00Z") })];
    expect(patternBreakdown(posts, daily, "UTC").find((r) => r.pattern === "story")!.followerDelta).toBe(30);
  });
});

describe("hook analysis", () => {
  it("detects length, question, numbers and concrete scenes in the first line", () => {
    expect(hookFeatures("ストレッチするなら、朝派？夜派？\n本文")).toMatchObject({ question: true, scene: true });
    expect(hookFeatures("昼休み5分でできる肩こりリセット3つ")).toMatchObject({ number: true, question: false, scene: true, length: 18 });
    expect(hookFeatures("肩こりの原因は肩じゃない")).toMatchObject({ number: false, question: false, scene: false });
  });
  it("splits top and bottom by engagement rate among rated posts", () => {
    const posts = [10, 20, 30, 40, 50, 60].map((l, i) => post(`p${i}`, { text: `投稿${i}`, m: m(1000, l) }));
    posts.push(post("low", { m: m(10, 9) }));
    const h = hookAnalysis(posts, 2);
    expect(h.top.map((p) => p.id)).toEqual(["p5", "p4"]);
    expect(h.bottom.map((p) => p.id)).toEqual(["p0", "p1"]);
    expect(h.topStats.count).toBe(2);
  });
});

describe("timing heatmap", () => {
  it("buckets by weekday and 3-hour slot in the user's time zone", () => {
    // 2026-12-01 (Tue) 12:30 UTC = 21:30 JST Tue
    const posts = [post("a", { postedAt: new Date("2026-12-01T12:30:00Z"), m: m(1000, 100) }), post("b", { postedAt: new Date("2026-12-08T13:00:00Z"), m: m(1000, 60) })];
    const heat = timingHeatmap(posts, "Asia/Tokyo");
    const cell = heat[1][7]; // 火, 21-24時
    expect(cell.count).toBe(2);
    expect(cell.rate).toBeCloseTo(0.08);
    expect(bestSlots(heat)).toHaveLength(1);
  });
});

describe("mock data and classifier", () => {
  it("mock classifier recovers the intended pattern for the demo history", () => {
    const h = buildMockHistory(Date.now());
    const correct = h.filter((p) => mockClassify(p.text) === p.truePattern).length;
    expect(correct / h.length).toBeGreaterThanOrEqual(0.9);
  });
  it("mock insights grow with age and never shrink", () => {
    const at = new Date("2026-12-01T12:00:00Z");
    const a = mockInsightsFor("x1", "本文", at, at.getTime() + 3_600_000, "howto");
    const b = mockInsightsFor("x1", "本文", at, at.getTime() + 7 * 86_400_000, "howto");
    expect(b.views).toBeGreaterThan(a.views);
  });
});

describe("validateReport", () => {
  const summary = {
    all_posts: [{ post_id: "p1" }, { post_id: "p2" }],
    top_posts: [{ post_id: "p1" }],
    bottom_posts: [{ post_id: "p2" }],
    sample: { posts: 2 },
  } as unknown as MetricsSummary;
  const imp = { what: "a", why: "b", how: "c", metric: "返信率", evidence: "返信率 2.1%", confidence: "仮説" as const };
  const good: ReportOutput = {
    summary: "s",
    wins: [{ point: "w", post_id: "p1", evidence: "表示 1200回" }],
    losses: [{ point: "l", post_id: "p2", evidence: "表示 80回" }],
    improvements: [imp, imp, imp],
    borrow_gap_review: [],
    next_week_plan: [{ pattern: "howto", count: 2, suggested_slots: ["火 21:00"], theme_hint: "t" }],
  };
  it("accepts a report with evidence", () => expect(validateReport(good, summary)).toBeNull());
  it("rejects too few improvements", () => expect(validateReport({ ...good, improvements: [imp, imp] }, summary)).toContain("3〜5"));
  it("rejects improvements without numbers", () => expect(validateReport({ ...good, improvements: [imp, imp, { ...imp, evidence: "多い" }] }, summary)).toContain("数字"));
  it("rejects unknown post ids", () => expect(validateReport({ ...good, wins: [{ point: "w", post_id: "zzz", evidence: "1回" }] }, summary)).toContain("zzz"));
});

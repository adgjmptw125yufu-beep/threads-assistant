import { describe, expect, it } from "vitest";
import { runMockTask } from "@/lib/ai/mock";
import { WeekPlanOutputSchema, type WeekPlanOutput } from "@/lib/ai/schemas";
import { addDays, checkWeekPlan, normalizeWeekPost, weekDays } from "@/lib/drafts/week";
import { runChecks } from "@/lib/checks";

const plan = (offerCount: 1 | 2): WeekPlanOutput =>
  WeekPlanOutputSchema.parse(runMockTask("week-plan", { offer_count: offerCount, offer: "オンライン個別ケア（初回無料）", target_short: "デスクワークの会社員" }));

describe("1週間分の投稿プランの検査", () => {
  it("誘導1件: 7日・誘導1件・残り6件で5つの型をすべて使う", () => {
    const p = plan(1);
    expect(checkWeekPlan(p, 1)).toBeNull();
    expect(p.posts.filter((x) => x.kind === "offer")).toHaveLength(1);
    expect(new Set(p.posts.filter((x) => x.kind === "regular").map((x) => x.pattern)).size).toBe(5);
  });
  it("誘導2件: 残り5件で5つの型を1回ずつ", () => {
    const p = plan(2);
    expect(checkWeekPlan(p, 2)).toBeNull();
    const regular = p.posts.filter((x) => x.kind === "regular").map((x) => x.pattern);
    expect(regular).toHaveLength(5);
    expect(new Set(regular).size).toBe(5);
  });
  it("形が合わないときは、直してほしい点を返す", () => {
    const p = plan(1);
    expect(checkWeekPlan({ ...p, posts: p.posts.slice(0, 6) }, 1)).toContain("7件ちょうど");
    expect(checkWeekPlan(p, 2)).toContain("2件にしてください");
    // 誘導を増やしすぎ
    expect(checkWeekPlan({ ...p, posts: p.posts.map((x) => ({ ...x, kind: "offer" as const })) }, 1)).toContain("1件にしてください");
    // 型が足りない（共感型を全部ノウハウ型にする）
    const noEmpathy = { ...p, posts: p.posts.map((x) => (x.pattern === "empathy" ? { ...x, pattern: "howto" as const } : x)) };
    expect(checkWeekPlan(noEmpathy, 1)).toContain("共感型");
    // 1日目に誘導
    const day1 = { ...p, posts: p.posts.map((x) => (x.day === 1 ? { ...x, kind: "offer" as const } : x.kind === "offer" ? { ...x, kind: "regular" as const, pattern: "empathy" as const } : x)) };
    expect(checkWeekPlan(day1, 1)).toContain("1日目");
    // 日付の重なり
    expect(checkWeekPlan({ ...p, posts: p.posts.map((x) => ({ ...x, day: x.day === 7 ? 6 : x.day })) }, 1)).toContain("1〜7");
  });
  it("1日2投稿: 14件で、同じ日は1回目と2回目に分かれる", () => {
    for (const offerCount of [1, 2]) {
      const p = WeekPlanOutputSchema.parse(runMockTask("week-plan", { offer_count: offerCount, per_day: 2 }));
      expect(p.posts).toHaveLength(14);
      expect(checkWeekPlan(p, offerCount, 2)).toBeNull();
      expect(checkWeekPlan({ ...p, posts: p.posts.filter((x) => x.slot === 1) }, offerCount, 2)).toContain("14件ちょうど");
      expect(checkWeekPlan({ ...p, posts: p.posts.map((x) => ({ ...x, slot: 1 })) }, offerCount, 2)).toContain("slot");
      expect(checkWeekPlan({ ...p, posts: p.posts.map((x) => ({ ...x, slot: x.slot! - 1 })) }, offerCount, 2)).toContain("slot");
    }
  });
  it("2件の誘導が続いているとやり直し", () => {
    const p = plan(2);
    const offers = p.posts.filter((x) => x.kind === "offer").map((x) => x.day);
    // 4日目と5日目にする
    const moved = p.posts.map((x) => (x.day === 5 ? { ...x, day: offers[1] } : x.day === offers[1] ? { ...x, day: 5 } : x));
    expect(checkWeekPlan({ ...p, posts: moved }, 2)).toContain("間をあけて");
  });
  it("誘導投稿は「案件への誘導（強）」のCTAで、誘導の文がないとチェックで止まる", () => {
    const offer = plan(1).posts.find((x) => x.kind === "offer")!;
    const d = normalizeWeekPost(offer);
    expect(d.ctaType).toBe("offer");
    expect(d.ctaStrength).toBe("強");
    const ctx = { ngWords: [], recentHooks: [] };
    const ok = runChecks({ pattern: d.pattern, body: d.body, continuation: d.continuation, ctaType: d.ctaType, ctaStrength: d.ctaStrength, ctaText: d.cta.text }, ctx);
    expect(ok.find((c) => c.id === "cta")).toMatchObject({ status: "pass", label: "案件への誘導" });
    const ng = runChecks({ pattern: d.pattern, body: d.body, continuation: d.continuation, ctaType: "offer", ctaStrength: "強", ctaText: "" }, ctx);
    expect(ng.find((c) => c.id === "cta")?.status).toBe("fail");
    // 通常の投稿は、これまでどおり型のCTA
    const reg = normalizeWeekPost(plan(1).posts.find((x) => x.kind === "regular" && x.pattern === "empathy")!);
    expect(reg).toMatchObject({ ctaType: "reply", ctaStrength: "小" });
  });
  it("日付と投稿時刻（月末・タイムゾーン）", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    const days = weekDays({ startDate: "2026-12-14", time: "07:30" }, "Asia/Tokyo");
    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({ day: 1, date: "2026-12-14", label: "12/14（月）" });
    expect(days[0].at.map((d) => d.toISOString())).toEqual(["2026-12-13T22:30:00.000Z"]);
    const twice = weekDays({ startDate: "2026-12-14", time: "07:30", time2: "20:00" }, "Asia/Tokyo");
    expect(twice[0].at[1].toISOString()).toBe("2026-12-14T11:00:00.000Z");
    expect(days[6].label).toBe("12/20（日）");
  });
});

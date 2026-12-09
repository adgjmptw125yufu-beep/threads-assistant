import { describe, expect, it } from "vitest";
import { replyStats, toStored, type StoredReply } from "@/lib/insights/replies";
import { loopSteps, type LoopFacts } from "@/lib/loop/status";
import { handoffResults } from "@/lib/insights/report";

const r = (o: Partial<StoredReply> & { id: string; text: string }): StoredReply => ({ username: "a", timestamp: null, mine: false, hidden: false, repliedTo: "root", ...o });

describe("reply stats", () => {
  it("counts replies from others, people, questions and unanswered questions", () => {
    const s = replyStats([
      r({ id: "1", text: "朝と夜どっちがいいですか？", username: "mika" }),
      r({ id: "2", text: "わかります", username: "mika" }),
      r({ id: "3", text: "座ったままでもできますか", username: "taro" }),
      r({ id: "4", text: "朝がおすすめです", mine: true, repliedTo: "1" }),
      r({ id: "5", text: "宣伝です？", username: "spam", hidden: true }),
    ]);
    expect(s).toMatchObject({ fromOthers: 3, people: 2, questions: 2, mine: 1, hidden: 1 });
    expect(s.unanswered.map((x) => x.id)).toEqual(["3"]);
  });

  it("maps the API fields and treats hidden/restricted replies as hidden", () => {
    expect(toStored({ id: "x", text: "hi", username: "u", is_reply_owned_by_me: true, hide_status: "NOT_HUSHED", replied_to: { id: "p" } })).toEqual({
      id: "x", text: "hi", username: "u", timestamp: null, mine: true, hidden: false, repliedTo: "p",
    });
    expect(toStored({ id: "y", hide_status: "HIDDEN" }).hidden).toBe(true);
    expect(toStored({ id: "z", hide_status: "RESTRICTED" }).hidden).toBe(true);
    expect(toStored({ id: "w", hide_status: "UNHUSHED" }).hidden).toBe(false);
  });
});

describe("loop status (A → B → C → B)", () => {
  const d = (s: string) => new Date(s);
  const base: LoopFacts = { comparisonFinalizedAt: null, borrow: null, publishedFromResearch: [], reports: [], draftsFromReport: [] };

  it("starts at the competitor analysis", () => {
    expect(loopSteps(base)).toMatchObject({ completed: false, next: "research" });
  });

  it("only counts reports created after a borrowed post was published", () => {
    const f: LoopFacts = {
      ...base,
      comparisonFinalizedAt: d("2026-12-01"),
      publishedFromResearch: [{ publishedAt: d("2026-12-03") }],
      reports: [{ id: "old", createdAt: d("2026-12-02") }],
      draftsFromReport: [{ reportId: "old", createdAt: d("2026-12-02") }],
    };
    expect(loopSteps(f)).toMatchObject({ completed: false, next: "report" });
    const f2 = { ...f, reports: [...f.reports, { id: "new", createdAt: d("2026-12-08") }] };
    expect(loopSteps(f2).next).toBe("next");
    const f3 = { ...f2, draftsFromReport: [...f2.draftsFromReport, { reportId: "new", createdAt: d("2026-12-08") }] };
    expect(loopSteps(f3)).toMatchObject({ completed: true, next: null });
  });
});

describe("handoff results", () => {
  it("compares posts made from the handoff with the others", () => {
    const m = (views: number, likes: number) => ({ views, likes, replies: 0, reposts: 0, quotes: 0, shares: 0 });
    const p = (id: string, fromResearch: boolean, fromReport: boolean, views: number, likes: number) => ({ id, text: "", postedAt: new Date(), pattern: null, fromResearch, fromReport, m: m(views, likes) });
    const res = handoffResults([p("a", true, false, 1000, 50), p("b", false, true, 500, 10), p("c", false, false, 200, 2), p("d", false, false, 50, 50)]);
    expect(res.from_research).toMatchObject({ posts: 1, avgViews: 1000, engagementRate: 0.05 });
    expect(res.from_report).toMatchObject({ posts: 1, avgViews: 500, engagementRate: 0.02 });
    // 表示回数100未満は率から外す
    expect(res.others).toMatchObject({ posts: 2, rated_posts: 1, avgViews: 125, engagementRate: 0.01 });
  });
});

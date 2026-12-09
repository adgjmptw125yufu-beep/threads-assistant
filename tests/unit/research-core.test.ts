import { describe, expect, it } from "vitest";
import {
  buildSheetRows,
  checkPostUrl,
  cleanComparison,
  formatStructure,
  matchEvidence,
  missingAnalysisFields,
  normalizeUsername,
  parseThreadsUrl,
  researchProgress,
  safeCell,
  SHEET_COLUMNS,
  toCsv,
  validateComparison,
  type AnalysisLike,
  type ComparisonContent,
} from "@/lib/research/core";

const done: AnalysisLike = {
  hook: "肩こりのストレッチ、夜だけやっていませんか？",
  structure: [
    { step: 1, role: "フック", device: "問いかけで自分ごとにする", text_excerpt: "" },
    { step: 2, role: "共感", device: "読者の本音を代わりに言う", text_excerpt: "" },
  ],
  funnelPlacement: "プロフィール文",
  funnelCta: "LINEで無料でどうぞ",
  funnelLinkTarget: "公式LINE",
  funnelOffer: "不明",
  insightFact: "返信が多い",
  insightReason: "行動を言い当てた",
  insightIfMe: "フックの型を借りる",
  whyReadToEnd: "図星だったから",
  author: "user",
};

describe("usernames and Threads URLs", () => {
  it("accepts @name, bare name and profile URLs", () => {
    expect(normalizeUsername("@Seitai_Tanaka")).toBe("seitai_tanaka");
    expect(normalizeUsername("seitai.tanaka")).toBe("seitai.tanaka");
    expect(normalizeUsername("https://www.threads.com/@seitai_tanaka")).toBe("seitai_tanaka");
    expect(normalizeUsername("https://www.threads.net/@abc/post/XyZ")).toBe("abc");
    expect(normalizeUsername("名前")).toBeNull();
    expect(normalizeUsername("a b")).toBeNull();
  });

  it("parses only threads.com / threads.net URLs", () => {
    expect(parseThreadsUrl("https://www.threads.com/@abc/post/C1x-Y_z")).toEqual({ username: "abc", postCode: "C1x-Y_z" });
    expect(parseThreadsUrl("https://threads.net/@abc")).toEqual({ username: "abc", postCode: null });
    expect(parseThreadsUrl("https://evil.example.com/@abc/post/1")).toBeNull();
    expect(parseThreadsUrl("javascript:alert(1)")).toBeNull();
    expect(parseThreadsUrl("not a url")).toBeNull();
  });

  it("checks that a post URL belongs to the account and normalizes it", () => {
    expect(checkPostUrl("https://www.threads.net/@ABC/post/Q1?xmt=1", "abc")).toEqual({ ok: true, url: "https://www.threads.com/@abc/post/Q1" });
    const other = checkPostUrl("https://www.threads.com/@xyz/post/Q1", "abc");
    expect(other.ok).toBe(false);
    if (!other.ok) expect(other.error).toContain("@abc の投稿URLではありません");
    expect(checkPostUrl("https://www.threads.com/@abc", "abc").ok).toBe(false);
  });
});

describe("analysis completeness and the 5-account gate", () => {
  it("lists missing fields, including the reader's own 'why I read to the end' and the owner's review of AI drafts", () => {
    expect(missingAnalysisFields(done)).toEqual([]);
    expect(missingAnalysisFields(null)).toEqual(["分析"]);
    expect(missingAnalysisFields({ ...done, whyReadToEnd: " " })).toEqual(["なぜ最後まで読んだか"]);
    expect(missingAnalysisFields({ ...done, author: "ai" })).toEqual(["本人の確認"]);
    expect(missingAnalysisFields({ ...done, funnelOffer: "" })).toEqual(["集客導線"]);
    expect(missingAnalysisFields({ ...done, structure: [] })).toEqual(["投稿の構成"]);
  });

  const acc = (n: number, analysis: AnalysisLike | null = done) =>
    Array.from({ length: n }, (_, i) => ({ username: `a${i}`, posts: [{ analysis }] }));

  it("cannot move to the cross comparison with fewer than 5 accounts", () => {
    const p = researchProgress(acc(4));
    expect(p.canCompare).toBe(false);
    expect(p.blockers[0]).toContain("あと1件");
  });

  it("can compare with 5 accounts once every post is analyzed", () => {
    expect(researchProgress(acc(5)).canCompare).toBe(true);
    const unfinished = researchProgress([...acc(4), { username: "x", posts: [{ analysis: { ...done, author: "ai" } }] }]);
    expect(unfinished.canCompare).toBe(false);
    expect(unfinished.blockers).toContain("分析が終わっていない投稿が1件あります");
  });

  it("an account without reference posts does not count and blocks until removed", () => {
    const p = researchProgress([...acc(5), { username: "empty", posts: [] }]);
    expect(p.accountsWithPosts).toBe(5);
    expect(p.canCompare).toBe(false);
    expect(p.blockers[0]).toContain("@empty");
    expect(researchProgress([...acc(4), { username: "empty", posts: [] }]).accountsWithPosts).toBe(4);
  });
});

describe("the 9-column sheet", () => {
  it("has the reference sheet's columns in the same order", () => {
    expect(SHEET_COLUMNS).toEqual([
      "アカウント名",
      "アカウントURL",
      "参考投稿URL",
      "反応が取れている投稿のフック（1行目）",
      "投稿の構成（役割＋仕掛け）",
      "反応の数",
      "集客導線",
      "自分の気づき",
      "なぜ最後まで読んだか",
    ]);
  });

  it("builds one row per reference post with the fields in order", () => {
    const rows = buildSheetRows({
      accounts: [
        {
          username: "abc",
          profileUrl: "https://www.threads.com/@abc",
          posts: [
            {
              postUrl: "https://www.threads.com/@abc/post/Q1",
              text: "1行目\n本文",
              likes: 286,
              replies: 38,
              countsCheckedOn: new Date("2026-12-09T00:00:00Z"),
              analysis: { ...done, funnelVerified: true },
            },
            { postUrl: "https://www.threads.com/@abc/post/Q2", text: "\n未分析の1行目\n本文", likes: 5, replies: 0, countsCheckedOn: null, analysis: null },
          ],
        },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveLength(9);
    expect(rows[0][0]).toBe("abc");
    expect(rows[0][3]).toBe(done.hook);
    expect(rows[0][4]).toBe("①フック: 問いかけで自分ごとにする\n②共感: 読者の本音を代わりに言う");
    expect(rows[0][5]).toBe("いいね286・返信38（2026/12/09時点）");
    expect(rows[0][6]).toContain("置き場所=プロフィール文");
    expect(rows[0][6]).toContain("（登録して中身を確認済み）");
    expect(rows[0][7]).toBe("事実=返信が多い\n理由=行動を言い当てた\n自分なら=フックの型を借りる");
    expect(rows[0][8]).toBe("図星だったから");
    // 未分析でも、フックは本文の1行目から入る
    expect(rows[1][3]).toBe("未分析の1行目");
    expect(rows[1][4]).toBe("");
  });

  it("skips empty structure steps when numbering", () => {
    expect(formatStructure([{ step: 1, role: "フック", device: "", text_excerpt: "" }, { step: 2, role: " ", device: "x", text_excerpt: "" }, { step: 3, role: "行動案内", device: "LINE", text_excerpt: "" }])).toBe("①フック\n②行動案内: LINE");
  });
});

describe("CSV", () => {
  it("is BOM-prefixed UTF-8 with CRLF and quotes cells with commas, quotes and newlines", () => {
    const csv = toCsv(["a", "b"], [["x,y", 'say "hi"'], ["line1\nline2", "plain"]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toBe('﻿a,b\r\n"x,y","say ""hi"""\r\n"line1\nline2",plain\r\n');
  });

  it("neutralizes cells that a spreadsheet would run as formulas", () => {
    expect(safeCell("=HYPERLINK(\"http://x\")")).toBe("'=HYPERLINK(\"http://x\")");
    expect(safeCell("+1")).toBe("'+1");
    expect(safeCell("-1")).toBe("'-1");
    expect(safeCell("@abc")).toBe("'@abc");
    expect(safeCell("ふつうの文")).toBe("ふつうの文");
    expect(toCsv(["h"], [["=1+1"]])).toContain("'=1+1");
  });
});

describe("cross comparison evidence", () => {
  const posts = [
    { username: "abc", postUrl: "https://www.threads.com/@abc/post/Q1" },
    { username: "def", postUrl: "https://www.threads.com/@def/post/Q2" },
  ];
  const ok: ComparisonContent = {
    common: [{ point: "1行目が問いかけ", evidence: ["@abc https://www.threads.com/@abc/post/Q1"] }],
    differences: [{ point: "共感の有無", evidence: ["@def https://www.threads.net/@def/post/Q2）"] }],
    borrow: { pattern: "問いかけ→共感→小さな解決策", reason: "読者が忙しいため", evidence: ["https://www.threads.com/@abc/post/Q1"] },
    gaps: [{ point: "実績を書いていない", evidence: ["@abc https://www.threads.com/@abc/post/Q1", "@def https://www.threads.com/@def/post/Q2"] }],
  };

  it("matches evidence to this research's posts by URL", () => {
    expect(matchEvidence("@abc https://www.threads.com/@abc/post/Q1", posts)?.username).toBe("abc");
    expect(matchEvidence("@def https://www.threads.net/@def/post/Q2）", posts)?.username).toBe("def");
    expect(matchEvidence("@abc https://www.threads.com/@abc/post/NOPE", posts)).toBeNull();
    expect(matchEvidence("@abc の投稿", posts)).toBeNull();
  });

  it("passes when each of the 4 items has evidence", () => {
    expect(validateComparison(ok, posts)).toBeNull();
  });

  it("fails when an item has no evidence or only unknown URLs", () => {
    const bad = { ...ok, gaps: [{ point: "実績を書いていない", evidence: ["一般的に言われている"] }] };
    expect(validateComparison(bad, posts)).toContain("④ 空いているところ");
    const noBorrowEvidence = { ...ok, borrow: { ...ok.borrow, evidence: ["https://www.threads.com/@zzz/post/Z9"] } };
    expect(validateComparison(noBorrowEvidence, posts)).toContain("③ 借りる型");
    expect(validateComparison({ ...ok, common: [] }, posts)).toContain("① 共通点: 1つ以上");
  });

  it("cleans evidence to '@name URL' of known posts and drops unknown ones", () => {
    const c = cleanComparison({ ...ok, common: [{ point: " a ", evidence: ["https://www.threads.com/@abc/post/Q1", "@abc https://www.threads.com/@abc/post/Q1", "x"] }, { point: "", evidence: [] }] }, posts);
    expect(c.common).toEqual([{ point: "a", evidence: ["@abc https://www.threads.com/@abc/post/Q1"] }]);
    expect(c.differences[0].evidence).toEqual(["@def https://www.threads.com/@def/post/Q2"]);
  });
});

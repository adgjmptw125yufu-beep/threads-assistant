import { describe, expect, it } from "vitest";
import { conceptSchema, parseNgWords } from "@/lib/concept";
import { POST_PATTERNS, getPattern, patternsAsMarkdownTable } from "@/lib/patterns";

describe("concept", () => {
  it("splits NG words by comma, 読点 and newline and dedupes", () => {
    expect(parseNgWords("絶対、必ず痩せる,治る\n絶対 ")).toEqual(["絶対", "必ず痩せる", "治る"]);
  });
  it("requires the main fields", () => {
    const r = conceptSchema.safeParse({ target: "", what: "x", strengths: "x", tone: "x" });
    expect(r.success).toBe(false);
  });
  it("treats empty offer as undefined", () => {
    const r = conceptSchema.parse({ target: "a", what: "b", strengths: "c", tone: "d", offer: "", ngWords: "" });
    expect(r.offer).toBeUndefined();
    expect(r.ngWords).toEqual([]);
  });
});

describe("POST_PATTERNS (spec 6.1)", () => {
  it("has exactly the 5 patterns in order", () => {
    expect(POST_PATTERNS.map((p) => p.label)).toEqual(["フック重視型", "共感型", "問いかけ型", "有益ノウハウ型", "体験談型"]);
  });
  it("matches the spec table", () => {
    expect(getPattern("hook")).toMatchObject({ thick: ["フック"], use: ["価値"], thin: ["共感", "行動"], cta: { type: "follow", strength: "中" } });
    expect(getPattern("empathy")).toMatchObject({ thick: ["共感"], use: ["フック", "行動"], thin: ["価値"], cta: { type: "reply", strength: "小" } });
    expect(getPattern("question")).toMatchObject({ thick: ["行動"], use: ["フック", "共感"], thin: ["価値"], cta: { type: "reply", strength: "小" } });
    expect(getPattern("howto")).toMatchObject({ thick: ["価値"], use: ["フック", "行動"], thin: ["共感"], cta: { type: "save", strength: "小" } });
    expect(getPattern("story")).toMatchObject({ thick: ["共感"], use: ["フック", "価値", "行動"], thin: [], cta: { type: "profile", strength: "中" } });
  });
  it("renders a markdown table for prompts", () => {
    const t = patternsAsMarkdownTable();
    expect(t.split("\n")).toHaveLength(7);
    expect(t).toContain("| 体験談型（story） | 共感 | フック・価値・行動 | なし |");
  });
});

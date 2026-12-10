import { describe, expect, it } from "vitest";
import { chatPrompt, parsePastedJson } from "@/lib/ai/manual";
import { ruleClassify } from "@/lib/pattern-rules";

describe("pasting the answer from claude.ai", () => {
  it("reads JSON inside a code block, with text around it", () => {
    const r = parsePastedJson('はい、作りました。\n\n```json\n{ "a": 1, "b": [1, 2] }\n```\n\nほかにも…');
    expect(r).toEqual({ ok: true, value: { a: 1, b: [1, 2] } });
  });
  it("reads bare JSON and fixes trailing commas and comments", () => {
    expect(parsePastedJson('{ "a": 1, /* note */ "b": [1, 2,], }')).toEqual({ ok: true, value: { a: 1, b: [1, 2] } });
  });
  it("explains what went wrong", () => {
    expect(parsePastedJson("")).toMatchObject({ ok: false, error: expect.stringContaining("貼り付けて") });
    expect(parsePastedJson("すみません、できません")).toMatchObject({ ok: false, error: expect.stringContaining("見つかりません") });
    expect(parsePastedJson('```json\n{ "a": 1, "b": \n```')).toMatchObject({ ok: false, error: expect.stringContaining("途中で切れて") });
  });
  it("builds a prompt that asks for one JSON code block and carries feedback", () => {
    const p = chatPrompt("本文", "改善案は3〜5個にしてください");
    expect(p).toContain("```json");
    expect(p).toContain("前回の出力の問題点");
    expect(p).toContain("改善案は3〜5個");
  });
});

describe("rule-based classification (no AI)", () => {
  it("classifies by the strongest element", () => {
    expect(ruleClassify("肩こりを楽にする3つのコツ\n① 肩を回す\n② 首を傾ける").pattern).toBe("howto");
    expect(ruleClassify("5年前の私は毎日頭痛薬を飲んでいました").pattern).toBe("story");
    expect(ruleClassify("ストレッチは朝派？夜派？\nコメントで教えてください").pattern).toBe("question");
    expect(ruleClassify("夕方になると肩が重い日、ありますよね").pattern).toBe("empathy");
    expect(ruleClassify("整体師が絶対にやらないこと").pattern).toBe("hook");
  });
});

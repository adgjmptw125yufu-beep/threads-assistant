import { describe, expect, it } from "vitest";
import { findAiStyle } from "@/lib/checks/ai-style";
import { aiStyleCheck } from "@/lib/checks";
import { renderPrompt } from "@/lib/ai/prompts";

describe("AIっぽい言い回し", () => {
  it("決まり文句・対比の多用・語尾の連続・記号を見つける", () => {
    expect(findAiStyle("大切なのは、続けること。だからこそ、小さな一歩から。")).toEqual(["「大切なのは」", "「だからこそ」", "「小さな一歩」"]);
    expect(findAiStyle("量ではなく質。速さじゃなくて順番。").join()).toContain("対比");
    expect(findAiStyle("朝に家計簿を開きました。夜に残高を見ました。昨日は早く寝ました。").join()).toContain("3回続く");
    expect(findAiStyle("続けるコツ——それは**休むこと**").length).toBe(2);
  });
  it("ふつうの話し言葉には反応しない。1つだけなら知らせるだけで、予約は止めない", () => {
    const natural = "給料日の3日前、残高を見て変な声が出た。\n旅行の写真を見返してたら、まあいいかってなる。\nよくない。\nみなさん、カードの明細っていつ見てます？";
    expect(findAiStyle(natural)).toEqual([]);
    expect(aiStyleCheck("大切なのは休むこと").status).toBe("pass");
    expect(aiStyleCheck("大切なのは休むこと。だからこそ寝る。").status).toBe("warn");
  });
  it("投稿を書く・直すプロンプトすべてに、同じルールが入る", async () => {
    for (const name of ["post-drafts", "week-plan", "post-rewrite", "post-humanize"]) {
      expect(await renderPrompt(name, {})).toContain("本人がスマホで打った文章だ");
    }
  });
});

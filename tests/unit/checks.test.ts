import { describe, expect, it } from "vitest";
import { hasFailures, runChecks, type DraftForCheck } from "@/lib/checks";
import { runMockTask } from "@/lib/ai/mock";
import { DraftsOutputSchema } from "@/lib/ai/schemas";
import { normalizeAiDraft } from "@/lib/drafts/service";
import { getPattern } from "@/lib/patterns";

const base: DraftForCheck = {
  pattern: "howto",
  body: "肩こりを楽にする3つのコツ\n\n① 昼休みに肩を回す\n② タイマーを1分\n③ できたら丸をつける\n\n保存しておいてくださいね。",
  continuation: [],
  ctaType: "save",
  ctaStrength: "小",
  ctaText: "保存しておいてくださいね",
};
const ctx = { ngWords: ["激安"], recentHooks: [] as string[] };
const byId = (r: ReturnType<typeof runChecks>, id: string) => r.find((x) => x.id === id)!;

describe("runChecks", () => {
  it("passes a good draft", () => {
    const r = runChecks(base, ctx);
    expect(hasFailures(r)).toBe(false);
    expect(byId(r, "emphasis").status).toBe("pass");
  });

  it("fails when the body is over 500", () => {
    const r = runChecks({ ...base, body: base.body + "あ".repeat(500) }, ctx);
    expect(byId(r, "length").status).toBe("fail");
  });

  it("checks the hook length (about 30 chars)", () => {
    expect(byId(runChecks({ ...base, body: "あ".repeat(40) + "\n本文" }, ctx), "hook").status).toBe("warn");
    expect(byId(runChecks({ ...base, body: "あ".repeat(50) + "\n本文" }, ctx), "hook").status).toBe("fail");
    expect(byId(runChecks({ ...base, body: "でも、肩こりは\n本文" }, ctx), "hook").status).toBe("warn");
  });

  it("fails when the CTA does not match the pattern", () => {
    expect(byId(runChecks({ ...base, ctaType: "follow", ctaStrength: "中" }, ctx), "cta").status).toBe("fail");
  });

  it("detects NG words, exaggeration and medical claims", () => {
    const r = runChecks({ ...base, body: base.body + "\n激安です。絶対に肩こりが治ります。" }, ctx);
    expect(byId(r, "ng_words").status).toBe("fail");
    expect(byId(r, "exaggeration").status).toBe("fail");
    expect(byId(r, "medical").status).toBe("fail");
  });

  it("does not flag soft wording", () => {
    const r = runChecks({ ...base, body: base.body + "\n肩が軽くなったと感じる方が多いです。痩せにくい方にも。" }, ctx);
    expect(byId(r, "medical").status).toBe("pass");
    expect(byId(r, "exaggeration").status).toBe("pass");
  });

  it("flags hooks too similar to past posts", () => {
    const r = runChecks(base, { ngWords: [], recentHooks: ["肩こりを楽にする3つのコツ！"] });
    expect(byId(r, "similar_hook").status).toBe("fail");
  });

  it("fails with more than 5 unique links", () => {
    const links = Array.from({ length: 6 }, (_, i) => `https://e${i}.com`).join(" ");
    expect(byId(runChecks({ ...base, body: base.body + "\n" + links }, ctx), "links").status).toBe("fail");
  });
});

describe("mock AI drafts (5 patterns from one theme)", () => {
  const out = DraftsOutputSchema.parse(
    runMockTask("post-drafts", { theme: "座り方で変わる肩こり", concern: "夕方になると肩がガチガチ", message: "座り方を少し変えるだけで楽になる" }),
  );

  it("returns all 5 patterns with CTA matching the pattern table", () => {
    expect(out.drafts.map((d) => d.pattern)).toEqual(["hook", "empathy", "question", "howto", "story"]);
    for (const d of out.drafts) {
      const p = getPattern(d.pattern);
      expect(d.cta.type).toBe(p.cta.type);
      expect(d.cta.strength).toBe(p.cta.strength);
    }
  });

  it("every mock draft passes the checks and emphasizes the right element", () => {
    for (const raw of out.drafts) {
      const d = normalizeAiDraft(raw);
      const r = runChecks(
        { pattern: d.pattern, body: d.body, continuation: d.continuation, ctaType: d.cta.type, ctaStrength: d.cta.strength, ctaText: d.cta.text },
        { ngWords: [], recentHooks: [] },
      );
      expect(r.filter((x) => x.status === "fail"), d.pattern).toEqual([]);
      expect(byId(r, "emphasis").status, d.pattern).toBe("pass");
    }
  });
});

describe("normalizeAiDraft", () => {
  it("prepends the hook, splits overflow into continuation, and fixes CTA to the pattern", () => {
    const d = normalizeAiDraft({
      pattern: "empathy",
      hook: "夜だけストレッチしていませんか？",
      body: "い".repeat(600),
      continuation: [],
      cta: { type: "follow", strength: "中", text: "返信で教えてください" },
      emphasis_note: "",
      aim: "",
    });
    expect(d.body.startsWith("夜だけストレッチしていませんか？")).toBe(true);
    expect(d.continuation.length).toBeGreaterThan(0);
    expect(d.cta).toMatchObject({ type: "reply", strength: "小" });
  });
});

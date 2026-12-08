import { describe, expect, it } from "vitest";
import { countUniqueLinks, firstLine, normalizeParts, similarity, splitForThreads, threadsLength, visibleLength } from "@/lib/checks/text";

describe("threadsLength (official 500-char rule)", () => {
  it("counts Japanese characters as 1", () => {
    expect(threadsLength("肩こりのストレッチ")).toBe(9);
  });
  it("counts emoji by UTF-8 bytes", () => {
    expect(threadsLength("😀")).toBe(4);
    expect(threadsLength("a😀b")).toBe(6);
    // ZWJ family emoji is one grapheme but many bytes
    expect(threadsLength("👨‍👩‍👧")).toBe(new TextEncoder().encode("👨‍👩‍👧").length);
    expect(visibleLength("👨‍👩‍👧")).toBe(1);
  });
});

describe("splitForThreads", () => {
  it("keeps short text as one part", () => {
    expect(splitForThreads("短い文")).toEqual(["短い文"]);
  });
  it("splits long text on paragraph boundaries, every part <= 500", () => {
    const para = "あ".repeat(300);
    const parts = splitForThreads([para, para, para].join("\n\n"));
    expect(parts).toHaveLength(3);
    for (const p of parts) expect(threadsLength(p)).toBeLessThanOrEqual(500);
  });
  it("splits a single huge paragraph by sentences and hard cut", () => {
    const text = ("これはテストの文です。".repeat(80)) + "い".repeat(700);
    const parts = splitForThreads(text);
    expect(parts.length).toBeGreaterThan(2);
    for (const p of parts) expect(threadsLength(p)).toBeLessThanOrEqual(500);
    expect(parts.join("").replace(/\s/g, "")).toBe(text);
  });
  it("respects emoji byte counting when splitting", () => {
    const parts = splitForThreads("😀".repeat(200));
    for (const p of parts) expect(threadsLength(p)).toBeLessThanOrEqual(500);
    expect(parts.length).toBe(2);
  });
});

describe("normalizeParts", () => {
  it("moves overflow of the body into the continuation", () => {
    const body = "フック\n\n" + "う".repeat(480) + "\n\n" + "え".repeat(100);
    const r = normalizeParts(body, ["続き"]);
    expect(threadsLength(r.body)).toBeLessThanOrEqual(500);
    expect(r.continuation[r.continuation.length - 1]).toBe("続き");
    expect(r.continuation.length).toBe(2);
  });
});

describe("helpers", () => {
  it("firstLine skips blank lines", () => {
    expect(firstLine("\n\n  一行目 \n二行目")).toBe("一行目");
  });
  it("counts unique links", () => {
    expect(countUniqueLinks("https://a.com https://a.com/ www.b.com http://c.jp/x")).toBe(3);
  });
  it("similarity is 1 for same text and low for different", () => {
    expect(similarity("肩こりのストレッチ、夜だけやっていませんか？", "肩こりのストレッチ、夜だけやっていませんか")).toBe(1);
    expect(similarity("肩こりは座り方で変わる", "朝ごはんを変えたら体重が落ちた")).toBeLessThan(0.3);
  });
});

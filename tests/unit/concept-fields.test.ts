import { describe, expect, it } from "vitest";
import { CONCEPT_FIELDS, countFilled, samplePostsFromCells, splitSamplePosts, parseConceptPaste, parseTsv } from "@/lib/concept-fields";
import { conceptSchema, conceptToPrompt, samplePostsToPrompt, shortTarget } from "@/lib/concept";

const cells = [
  "みお｜朝5分の家計メモ",
  "＼「また赤字…」を卒業したい人へ／\n毎朝1つ、家計のコツ",
  "【過去】貯金ゼロ\n【現在】家計メモ歴3年",
  "3か月後までに相談を月5件",
  "32歳の会社員",
  "・給料日前に残高を見て落ち込む",
  "・朝5分でできる家計メモ",
  "・残高を見ても落ち込まない",
  "①私\n②です・ます調",
  '「節約」ではなく"メモ"から始める',
  "リンク先：公式LINE\nオファー：家計メモの型（無料）",
  "・投資のすすめ",
];
const q = (v: string) => (/[\n"\t]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const SHEET_LABELS = ["アカウント名", "プロフィール文\n（下書き）", "キャラクター設定", "最終ゴール（KGI）", "ターゲット（誰に）", "ターゲットの悩み・課題", "提供価値①　機能的価値", "提供価値②　情緒的価値", "トンマナ（どんな文体で）", "競合との差別化ポイント", "導線先", "発信しないこと"];

describe("コンセプト設計シートの貼り付け", () => {
  it("改行や引用符を含むマスを1つのマスとして読む", () => {
    expect(parseTsv('a\t"b\n""c"""\r\nd\t')).toEqual([["a", 'b\n"c"'], ["d", ""]]);
  });

  it("記入欄だけの12マスを、上から順に入れる", () => {
    const r = parseConceptPaste(cells.map(q).join("\r\n") + "\r\n");
    if (!r.ok) throw new Error(r.error);
    expect(CONCEPT_FIELDS.map((f) => r.values[f.key])).toEqual(cells);
    expect(r.values.offer).toBe("家計メモの型（無料）");
    expect(r.count).toBe(12);
  });

  it("項目名を含む範囲なら項目名で照合し、1回目と2回目があれば2回目を使う", () => {
    const rows = cells.map((c, i) => [String(i + 1), SHEET_LABELS[i], `古い${i}`, c, i === 4 ? "メモ" : ""].map(q).join("\t"));
    const r = parseConceptPaste(["No.\t項目\t1回目\t2回目\t", ...rows].join("\n"));
    if (!r.ok) throw new Error(r.error);
    expect(CONCEPT_FIELDS.map((f) => r.values[f.key])).toEqual(cells);
  });

  it("途中の空欄はとばし、12マスでない貼り付けは断る", () => {
    const r = parseConceptPaste(cells.map((c, i) => (i === 3 ? "" : q(c))).join("\n"));
    expect(r.ok && r.values.goal === undefined && r.values.target === cells[4]).toBe(true);
    expect(parseConceptPaste("こんにちは").ok).toBe(false);
    expect(parseConceptPaste("a\nb\nc").ok).toBe(false);
  });
});

describe("お手本の投稿", () => {
  it("---の行で分け、表のマスは自動で区切る。ふつうの文章はそのまま", () => {
    expect(splitSamplePosts("a\r\n\r\nb\r\n---\r\nc\n---\n")).toEqual(["a\n\nb", "c"]);
    expect(splitSamplePosts(null)).toEqual([]);
    expect(splitSamplePosts(samplePostsFromCells('"1行目\n\n2行目"\n"別の\n投稿"'))).toEqual(["1行目\n\n2行目", "別の\n投稿"]);
    expect(samplePostsFromCells("1行目\n\n2行目")).toBeNull();
    expect(samplePostsToPrompt("a\n---\nb")).toContain("<お手本 2>\nb\n</お手本 2>");
    expect(samplePostsToPrompt("")).toBe("なし");
  });
});

describe("アカウント設計", () => {
  const min = { target: "a", what: "b", tone: "c" };
  it("必須は3つだけ。長すぎる欄は項目名つきで知らせる", () => {
    expect(conceptSchema.parse(min)).toMatchObject({ strengths: "", ngWords: [] });
    const r = conceptSchema.safeParse({ ...min, avoid: "あ".repeat(3001) });
    expect(r.error?.issues[0].message).toContain("発信しないこと");
  });
  it("12項目すべてがAIへの文に入り、空欄は未記入と伝える", () => {
    const full = Object.fromEntries(CONCEPT_FIELDS.map((f, i) => [f.key, cells[i]])) as Record<(typeof CONCEPT_FIELDS)[number]["key"], string>;
    const text = conceptToPrompt({ ...full, strengths: "", ngWords: ["絶対"] });
    for (const c of cells) expect(text).toContain(c);
    expect(text).toContain("【強み・実績（事実）】\n（未記入）");
    expect(text).toContain("【NGワード】\n絶対");
    expect(countFilled(full)).toBe(12);
    expect(countFilled({ target: "a", avoid: " " })).toBe(1);
  });
  it("短いターゲット名は1行・40文字まで", () => {
    expect(shortTarget("\n32歳の会社員\n詳細")).toBe("32歳の会社員");
    expect(shortTarget("あ".repeat(50))).toHaveLength(41);
  });
});

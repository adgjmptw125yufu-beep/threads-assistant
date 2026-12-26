import { z } from "zod";
import { CONCEPT_FIELDS, SAMPLE_POSTS_MAX, splitSamplePosts, type ConceptKey } from "./concept-fields";

/** NGワードの入力（カンマ・読点・改行区切り）を配列にする */
export function parseNgWords(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,、，\n]+/)
        .map((w) => w.trim())
        .filter(Boolean),
    ),
  ).slice(0, 100);
}

const text = (key: ConceptKey) => {
  const f = CONCEPT_FIELDS.find((x) => x.key === key)!;
  // ブラウザは改行を CRLF で送るので、数える前にそろえる
  return z
    .string()
    .transform((v) => v.replace(/\r\n/g, "\n").trim())
    .pipe(z.string().max(f.max, `「${f.label}」は${f.max}文字以内にしてください`));
};
const required = (key: ConceptKey) =>
  text(key).pipe(z.string().min(1, `「${CONCEPT_FIELDS.find((x) => x.key === key)!.label}」を入力してください`));
const optional = (key: ConceptKey) => text(key).optional().transform((v) => v || undefined);

export const conceptSchema = z.object({
  accountName: optional("accountName"),
  bio: optional("bio"),
  character: optional("character"),
  goal: optional("goal"),
  target: required("target"),
  pains: optional("pains"),
  what: required("what"),
  emotionalValue: optional("emotionalValue"),
  tone: required("tone"),
  usp: optional("usp"),
  funnel: optional("funnel"),
  avoid: optional("avoid"),
  samplePosts: z
    .string()
    .transform((v) => v.replace(/\r\n/g, "\n").trim())
    .pipe(z.string().max(SAMPLE_POSTS_MAX, `「お手本の投稿」は合わせて${SAMPLE_POSTS_MAX}文字以内にしてください`))
    .optional()
    .transform((v) => v || undefined),
  strengths: z.string().trim().max(1000, "「強み・実績」は1000文字以内にしてください").default(""),
  offer: z.string().trim().max(500, "「誘導する案件」は500文字以内にしてください").optional().transform((v) => v || undefined),
  ngWords: z.string().max(2000, "「NGワード」は2000文字以内にしてください").default("").transform(parseNgWords),
});

export type ConceptInput = z.infer<typeof conceptSchema>;

type ConceptForPrompt = { target: string; what: string; tone: string; strengths: string; offer?: string | null; ngWords: string[] } & Partial<
  Record<ConceptKey, string | null>
>;

/** AIプロンプトに渡すためのテキスト（12項目＋補足。空欄は「（未記入）」） */
export function conceptToPrompt(c: ConceptForPrompt): string {
  const section = (label: string, value?: string | null) => `【${label}】\n${value?.trim() || "（未記入）"}`;
  return [
    ...CONCEPT_FIELDS.flatMap((f) => {
      const s = [section(f.label, c[f.key])];
      if (f.key === "character") s.push(section("強み・実績（事実）", c.strengths));
      if (f.key === "funnel") s.push(section("誘導する案件", c.offer));
      return s;
    }),
    `【NGワード】\n${c.ngWords.length ? c.ngWords.join("、") : "なし"}`,
  ].join("\n\n");
}

/** 投稿を書くプロンプトに渡す、お手本の投稿（なければ「なし」） */
export function samplePostsToPrompt(text: string | null | undefined): string {
  return splitSamplePosts(text).map((p, i) => `<お手本 ${i + 1}>\n${p}\n</お手本 ${i + 1}>`).join("\n") || "なし";
}

/** 見出しなどに使う、ターゲットの短い言い方 */
export function shortTarget(target: string): string {
  const line = target.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return line.length > 40 ? `${line.slice(0, 40)}…` : line;
}

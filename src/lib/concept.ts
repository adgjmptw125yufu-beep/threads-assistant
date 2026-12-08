import { z } from "zod";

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

export const conceptSchema = z.object({
  target: z.string().trim().min(1, "「誰に」を入力してください").max(300),
  what: z.string().trim().min(1, "「何を」を入力してください").max(300),
  strengths: z.string().trim().min(1, "「強み・実績」を入力してください").max(1000),
  offer: z.string().trim().max(500).optional().transform((v) => (v ? v : undefined)),
  tone: z.string().trim().min(1, "「口調」を入力してください").max(200),
  ngWords: z.string().max(2000).default("").transform(parseNgWords),
});

export type ConceptInput = z.infer<typeof conceptSchema>;

/** AIプロンプトに渡すためのテキスト */
export function conceptToPrompt(c: {
  target: string;
  what: string;
  strengths: string;
  offer?: string | null;
  tone: string;
  ngWords: string[];
}): string {
  return [
    `誰に: ${c.target}`,
    `何を: ${c.what}`,
    `強み・実績: ${c.strengths}`,
    `オファー: ${c.offer || "なし"}`,
    `口調: ${c.tone}`,
    `NGワード: ${c.ngWords.length ? c.ngWords.join("、") : "なし"}`,
  ].join("\n");
}

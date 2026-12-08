/**
 * AI出力のスキーマ（仕様 第8章）。Claude API の構造化出力にそのまま渡すため zod/v4 で書く。
 * JSON Schema の制約（minLength など）は API 側では使えないため、件数などの検証はアプリ側で行う。
 */
import * as z from "zod/v4";

export const PatternEnum = z.enum(["hook", "empathy", "question", "howto", "story"]);
export const CtaTypeEnum = z.enum(["follow", "reply", "save", "profile"]);
export const CtaStrengthEnum = z.enum(["小", "中"]);

export const DraftSchema = z.object({
  pattern: PatternEnum,
  hook: z.string(),
  body: z.string(),
  continuation: z.array(z.string()),
  cta: z.object({ type: CtaTypeEnum, strength: CtaStrengthEnum, text: z.string() }),
  emphasis_note: z.string(),
});
export type AiDraft = z.infer<typeof DraftSchema>;

/** 8.3 投稿案の作成 */
export const DraftsOutputSchema = z.object({ drafts: z.array(DraftSchema) });
export type DraftsOutput = z.infer<typeof DraftsOutputSchema>;

/** 投稿案の再指示（「もっと短く」など） */
export const RewriteOutputSchema = z.object({ draft: DraftSchema, change_note: z.string() });
export type RewriteOutput = z.infer<typeof RewriteOutputSchema>;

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

/** 自分の投稿のパターン分類（機能C） */
export const ClassifyOutputSchema = z.object({
  items: z.array(z.object({ id: z.string(), pattern: PatternEnum, reason: z.string() })),
});
export type ClassifyOutput = z.infer<typeof ClassifyOutputSchema>;

/** 8.4 改善レポート */
const Evidence = z.object({ point: z.string(), post_id: z.string(), evidence: z.string() });
export const ReportOutputSchema = z.object({
  summary: z.string(),
  wins: z.array(Evidence),
  losses: z.array(Evidence),
  improvements: z.array(
    z.object({
      what: z.string(),
      why: z.string(),
      how: z.string(),
      metric: z.string(),
      evidence: z.string(),
      confidence: z.enum(["仮説", "根拠あり"]),
    }),
  ),
  borrow_gap_review: z.array(
    z.object({ kind: z.enum(["借りる型", "空いているところ"]), item: z.string(), status: z.enum(["未試行", "試行済み"]), result: z.string() }),
  ),
  next_week_plan: z.array(
    z.object({ pattern: PatternEnum, count: z.number(), suggested_slots: z.array(z.string()), theme_hint: z.string() }),
  ),
});
export type ReportOutput = z.infer<typeof ReportOutputSchema>;

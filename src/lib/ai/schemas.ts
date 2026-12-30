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
  /** この投稿のねらい（誰に・何を思い出してもらい、どんな工夫でどんな反応をねらうか） */
  aim: z.string(),
});
export type AiDraft = z.infer<typeof DraftSchema>;

/** 8.3 投稿案の作成 */
export const DraftsOutputSchema = z.object({ drafts: z.array(DraftSchema) });
export type DraftsOutput = z.infer<typeof DraftsOutputSchema>;

/** 1週間分の投稿プラン（7日・1日1〜2投稿。案件への誘導は1〜2件、ほかは5つの型をすべて使う） */
export const WeekPostSchema = z.object({
  day: z.number(),
  /** その日の何回目か（1日1投稿なら 1。前の形の依頼への回答には無い） */
  slot: z.number().optional(),
  kind: z.enum(["regular", "offer"]),
  pattern: PatternEnum,
  theme: z.string(),
  hook: z.string(),
  body: z.string(),
  continuation: z.array(z.string()),
  cta_text: z.string(),
  emphasis_note: z.string(),
  /** なぜこの日にこの投稿を置くか */
  aim: z.string(),
});
export type WeekPost = z.infer<typeof WeekPostSchema>;
export const WeekPlanOutputSchema = z.object({ week_theme: z.string(), posts: z.array(WeekPostSchema) });
export type WeekPlanOutput = z.infer<typeof WeekPlanOutputSchema>;

/** できている投稿案を、まとめて自然な文に直す */
export const HumanizeOutputSchema = z.object({
  posts: z.array(z.object({ no: z.number(), body: z.string(), continuation: z.array(z.string()), cta_text: z.string() })),
});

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

/** 8.1 投稿の構成分析（機能A） */
export const PostAnalysisOutputSchema = z.object({
  hook: z.string(),
  structure: z.array(z.object({ step: z.number(), role: z.string(), device: z.string(), text_excerpt: z.string() })),
  funnel: z.object({ placement: z.string(), cta: z.string(), link_target: z.string(), offer: z.string() }),
  insight_draft: z.object({ fact: z.string(), reason: z.string(), if_me: z.string() }),
  pattern: PatternEnum,
});
export type PostAnalysisOutput = z.infer<typeof PostAnalysisOutputSchema>;

/** 8.2 横断比較（機能A）。evidence は「@アカウント名 投稿URL」 */
const ComparisonPoint = z.object({ point: z.string(), evidence: z.array(z.string()) });
export const CrossComparisonOutputSchema = z.object({
  common: z.array(ComparisonPoint),
  differences: z.array(ComparisonPoint),
  borrow: z.object({ pattern: z.string(), reason: z.string(), evidence: z.array(z.string()) }),
  gaps: z.array(ComparisonPoint),
});
export type CrossComparisonOutput = z.infer<typeof CrossComparisonOutputSchema>;

/** 返信の要約（機能C。threads_read_replies） */
export const ReplySummaryOutputSchema = z.object({
  summary: z.string(),
  themes: z.array(z.object({ theme: z.string(), count: z.number().int().min(0), examples: z.array(z.string()).max(3) })).min(1).max(6),
  questions: z.array(z.string()).max(5),
  next_post_ideas: z.array(z.string()).min(1).max(3),
});
export type ReplySummaryOutput = z.infer<typeof ReplySummaryOutputSchema>;

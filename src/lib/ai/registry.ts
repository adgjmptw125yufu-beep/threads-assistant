import type * as z from "zod/v4";
import {
  ClassifyOutputSchema,
  CrossComparisonOutputSchema,
  DraftsOutputSchema,
  HumanizeOutputSchema,
  PostAnalysisOutputSchema,
  ReplySummaryOutputSchema,
  ReportOutputSchema,
  RewriteOutputSchema,
  WeekPlanOutputSchema,
} from "./schemas";

/** AIの仕事ごとの出力スキーマと、画面に出す名前（貼り戻された回答をここで検証する） */
export const AI_TASKS: Record<string, { label: string; schema: z.ZodType }> = {
  "post-drafts": { label: "5パターンの投稿案", schema: DraftsOutputSchema },
  "week-plan": { label: "1週間分の投稿プラン", schema: WeekPlanOutputSchema },
  "post-rewrite": { label: "投稿案の書き直し", schema: RewriteOutputSchema },
  "post-humanize": { label: "AIっぽさをまとめて直す", schema: HumanizeOutputSchema },
  "pattern-classify": { label: "投稿のパターン分け", schema: ClassifyOutputSchema },
  "improvement-report": { label: "改善レポート", schema: ReportOutputSchema },
  "post-analysis": { label: "競合の投稿の分析", schema: PostAnalysisOutputSchema },
  "cross-comparison": { label: "競合の横断比較", schema: CrossComparisonOutputSchema },
  "reply-summary": { label: "返信のまとめ", schema: ReplySummaryOutputSchema },
};

export function taskLabel(task: string): string {
  return AI_TASKS[task]?.label ?? task;
}

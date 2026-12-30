import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isManualPending, withManualAnswer } from "@/lib/ai/manual";
import { aiErrorMessage, AiError } from "@/lib/ai/errors";
import { generateDraftBatch, regenerateDraft, rewriteDraft, type DraftInput } from "@/lib/drafts/service";
import { humanizeBatch } from "@/lib/drafts/humanize";
import { generateWeekPlan, type WeekInput } from "@/lib/drafts/week";
import { generateReport, ReportError } from "@/lib/insights/report";
import { ReplyError, summarizeReplies } from "@/lib/insights/replies";
import { compareAnalysisWithAi, compareComparisonWithAi, draftAllAnalyses, draftAnalysis, draftComparison, ResearchError } from "@/lib/research/service";
import type { PatternKey } from "@/lib/patterns";

/**
 * コピー＆貼り付けモードの「続きの処理」。
 * AIを使う操作が止まったとき、その操作の中身（action と args）を AiRequest に保存しておき、
 * 回答が貼り戻されたら、同じ処理をもう一度動かす（このときAIの代わりに貼り戻された回答を使う）。
 */
export interface Resume {
  action: keyof typeof HANDLERS;
  args: Record<string, unknown>;
}

const q = (url: string, k: string, v: string) => `${url}${url.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(v)}`;
const str = (v: unknown) => String(v ?? "");
const refreshResearch = (id: string) => {
  revalidatePath("/research");
  revalidatePath(`/research/${id}`, "layout");
};

interface Handler {
  /** 処理が終わったあとに開く画面 */
  run: (userId: string, args: Record<string, unknown>, requestId: string) => Promise<string>;
  /** うまくいかなかったときに戻る画面 */
  back: (args: Record<string, unknown>) => string;
}

const HANDLERS = {
  "drafts.generate": {
    async run(userId, a) {
      const id = await generateDraftBatch(userId, a.input as DraftInput, a.opts as { reportId?: string; researchId?: string });
      revalidatePath("/drafts");
      return `/drafts/batch/${id}`;
    },
    back: () => "/drafts/new",
  },
  "drafts.week": {
    async run(userId, a) {
      const id = await generateWeekPlan(userId, a.input as WeekInput);
      revalidatePath("/drafts");
      return `/drafts/week/${id}`;
    },
    back: () => "/drafts/week/new",
  },
  "drafts.humanize": {
    async run(userId, a) {
      const r = await humanizeBatch(userId, str(a.batchId));
      revalidatePath("/", "layout");
      return `${str(a.back)}?natural=${r.changed}&unscheduled=${r.unscheduled}`;
    },
    back: (a) => str(a.back) || "/drafts",
  },
  "drafts.regenerate": {
    async run(userId, a) {
      await regenerateDraft(userId, str(a.draftId));
      revalidatePath(str(a.back));
      return str(a.back);
    },
    back: (a) => str(a.back) || "/drafts",
  },
  "drafts.rewrite": {
    async run(userId, a, requestId) {
      const edit = a.edit as { draftId: string; body: string; continuation: string[]; ctaText: string };
      const draft = await prisma.postDraft.findFirstOrThrow({ where: { id: edit.draftId, userId } });
      const r = await rewriteDraft(
        userId,
        { pattern: draft.pattern as PatternKey, body: edit.body, continuation: edit.continuation, ctaText: edit.ctaText, emphasisNote: draft.emphasisNote, aim: draft.aim, ctaType: draft.ctaType },
        str(a.instruction),
      );
      // 書き直しは保存しない。編集画面に「まだ保存していない書き直し」として渡す
      const output = { body: r.draft.body, continuation: r.draft.continuation, ctaText: r.draft.cta.text, changeNote: r.changeNote };
      await prisma.aiRequest.update({ where: { id: requestId }, data: { output: output as Prisma.InputJsonValue } });
      return `/drafts/${edit.draftId}?rewrite=${requestId}`;
    },
    back: (a) => `/drafts/${str((a.edit as { draftId?: string })?.draftId)}`,
  },
  "report.generate": {
    async run(userId, a) {
      const r = await generateReport(userId, { trigger: "manual", days: Number(a.days) === 30 ? 30 : 7 });
      revalidatePath("/reports");
      revalidatePath("/dashboard");
      return `/reports/${r.id}`;
    },
    back: () => "/reports",
  },
  "research.draftAnalysis": {
    async run(userId, a) {
      await draftAnalysis(userId, str(a.postId));
      refreshResearch(str(a.researchId));
      return q(str(a.back), "msg", "AIの下書きを作りました。内容を確かめて、直してから保存してください");
    },
    back: (a) => str(a.back) || "/research",
  },
  "research.draftAll": {
    async run(userId, a) {
      // 1件ずつ依頼する。下書き済みの投稿は飛ばすので、貼り戻すたびに次の投稿へ進む
      await draftAllAnalyses(userId, str(a.researchId));
      refreshResearch(str(a.researchId));
      return q(`/research/${str(a.researchId)}/analysis`, "msg", "すべての下書きを作りました。1件ずつ確かめて、「なぜ最後まで読んだか」を書いてください");
    },
    back: (a) => `/research/${str(a.researchId)}/analysis`,
  },
  "research.compareAnalysis": {
    async run(userId, a) {
      await compareAnalysisWithAi(userId, str(a.postId));
      refreshResearch(str(a.researchId));
      return q(str(a.back), "msg", "AIの見立てを作りました。自分の分析と見比べてみてください");
    },
    back: (a) => str(a.back) || "/research",
  },
  "research.draftComparison": {
    async run(userId, a) {
      await draftComparison(userId, str(a.researchId));
      refreshResearch(str(a.researchId));
      return q(`/research/${str(a.researchId)}/compare`, "msg", "AIの下書きを作りました。根拠の投稿を確かめて、直してから確定してください");
    },
    back: (a) => `/research/${str(a.researchId)}/compare`,
  },
  "research.compareComparison": {
    async run(userId, a) {
      await compareComparisonWithAi(userId, str(a.researchId));
      refreshResearch(str(a.researchId));
      return q(`/research/${str(a.researchId)}/compare`, "msg", "AIの見立てを作りました。自分の横断比較と見比べてみてください");
    },
    back: (a) => `/research/${str(a.researchId)}/compare`,
  },
  "replies.summarize": {
    async run(userId, a) {
      await summarizeReplies(userId, str(a.postId));
      revalidatePath(`/insights/posts/${str(a.postId)}`);
      return q(`/insights/posts/${str(a.postId)}`, "msg", "返信をまとめました");
    },
    back: (a) => `/insights/posts/${str(a.postId)}`,
  },
} satisfies Record<string, Handler>;

export type ResumeAction = keyof typeof HANDLERS;

export function isResumeAction(v: unknown): v is ResumeAction {
  return typeof v === "string" && v in HANDLERS;
}

export function resumeBack(resume: Resume | null): string {
  return resume && isResumeAction(resume.action) ? HANDLERS[resume.action].back(resume.args) : "/dashboard";
}

function errorText(e: unknown): string {
  if (e instanceof AiError) return aiErrorMessage(e);
  if (e instanceof ResearchError || e instanceof ReportError || e instanceof ReplyError) return e.message;
  if (e instanceof Error && /[ぁ-んァ-ン一-龥]/.test(e.message)) return e.message;
  return "うまくいきませんでした。もう一度お試しください。";
}

/** 貼り戻された回答で、止まっていた処理を続ける。開く画面のURLを返す */
export async function resumeWithAnswer(userId: string, req: { id: string; task: string; resume: unknown }, answer: unknown): Promise<string> {
  const resume = req.resume as Resume | null;
  if (!resume || !isResumeAction(resume.action)) return "/dashboard";
  try {
    return await withManualAnswer(req.task, answer, () => HANDLERS[resume.action].run(userId, resume.args, req.id));
  } catch (e) {
    if (isManualPending(e)) {
      // 次の依頼（続きの投稿・作り直し）が必要: 同じ続きの処理を引き継ぐ
      await prisma.aiRequest.update({ where: { id: e.requestId }, data: { resume: resume as unknown as Prisma.InputJsonValue } });
      return `/ai/${e.requestId}`;
    }
    return q(HANDLERS[resume.action].back(resume.args), "error", errorText(e));
  }
}

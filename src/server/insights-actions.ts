"use server";

import { goToManualAi } from "./ai-flow";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSessionUserId } from "@/lib/auth/session";
import { syncAccount } from "@/lib/insights/sync";
import { setPostPattern } from "@/lib/insights/classify";
import { generateReport, ReportError } from "@/lib/insights/report";
import { fetchReplies, ReplyError, summarizeReplies } from "@/lib/insights/replies";
import { aiErrorMessage, AiError } from "@/lib/ai/errors";
import { PATTERN_KEYS, type PatternKey } from "@/lib/patterns";

async function uid() {
  const id = await getSessionUserId();
  if (!id) redirect("/login");
  return id;
}

const back = (formData: FormData, fallback: string) => {
  const b = String(formData.get("back") ?? fallback);
  return b.startsWith("/") ? b : fallback;
};
const withParam = (url: string, k: string, v: string) => `${url}${url.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(v)}`;

/** 「今すぐ取り込む」: 新しい投稿・指標・フォロワー数を取り込み、未分類の投稿をAIで分類する */
export async function syncNowAction(formData: FormData) {
  const userId = await uid();
  const to = back(formData, "/insights");
  const acc = await prisma.threadsAccount.findUnique({ where: { userId }, select: { postsImportedAt: true, needsReauth: true } });
  if (!acc || acc.needsReauth) redirect(withParam(to, "error", "Threadsとの連携が切れています。設定から再連携してください"));
  const r = await syncAccount(userId, new Date(), { full: !acc.postsImportedAt });
  revalidatePath("/insights", "layout");
  revalidatePath("/dashboard");
  if (r.error) redirect(withParam(to, "error", "取り込みの途中でエラーになりました。少し待ってからもう一度お試しください"));
  redirect(withParam(to, "synced", `${r.imported}件の新しい投稿・${r.metrics}件の指標を取り込み、${r.classified}件を分類しました`));
}

/** 投稿のパターンを手で直す */
export async function setPatternAction(formData: FormData) {
  const userId = await uid();
  const postId = String(formData.get("postId") ?? "");
  const raw = String(formData.get("pattern") ?? "");
  const pattern = (PATTERN_KEYS as string[]).includes(raw) ? (raw as PatternKey) : null;
  await setPostPattern(userId, postId, pattern);
  revalidatePath("/insights", "layout");
}

export interface ReportState {
  error?: string;
}

/** 改善レポートを今すぐ作る */
export async function generateReportAction(_prev: ReportState, formData: FormData): Promise<ReportState> {
  const userId = await uid();
  const days = Number(formData.get("days")) === 30 ? 30 : 7;
  let id: string;
  try {
    id = (await generateReport(userId, { trigger: "manual", days })).id;
  } catch (e) {
    await goToManualAi(e, "report.generate", { days });
    if (e instanceof ReportError) return { error: e.message };
    if (e instanceof AiError) return { error: aiErrorMessage(e) };
    console.error("[report] failed", e instanceof Error ? e.name : "unknown");
    return { error: "レポートを作れませんでした。少し待ってからお試しください。" };
  }
  revalidatePath("/reports");
  revalidatePath("/dashboard");
  redirect(`/reports/${id}`);
}

const replyErr = (e: unknown) => (e instanceof ReplyError ? e.message : e instanceof AiError ? aiErrorMessage(e) : "うまくいきませんでした。もう一度お試しください");

/** 投稿への返信を取り込む（threads_read_replies） */
export async function fetchRepliesAction(formData: FormData) {
  const userId = await uid();
  const postId = String(formData.get("postId") ?? "");
  const to = `/insights/posts/${encodeURIComponent(postId)}`;
  let n: number;
  try {
    n = await fetchReplies(userId, postId);
  } catch (e) {
    redirect(withParam(to, "error", replyErr(e)));
  }
  revalidatePath(to);
  redirect(withParam(to, "msg", `返信を${n}件取得しました`));
}

/** 返信の内容をAIで要約する */
export async function summarizeRepliesAction(formData: FormData) {
  const userId = await uid();
  const postId = String(formData.get("postId") ?? "");
  const to = `/insights/posts/${encodeURIComponent(postId)}`;
  try {
    await summarizeReplies(userId, postId);
  } catch (e) {
    await goToManualAi(e, "replies.summarize", { postId });
    redirect(withParam(to, "error", replyErr(e)));
  }
  revalidatePath(to);
  redirect(withParam(to, "msg", "返信をまとめました"));
}

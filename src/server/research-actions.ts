"use server";

import { goToManualAi } from "./ai-flow";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionUserId } from "@/lib/auth/session";
import { AiError, aiErrorMessage } from "@/lib/ai/errors";
import {
  addAccount,
  addPost,
  compareAnalysisWithAi,
  compareComparisonWithAi,
  createResearch,
  deleteAccount,
  deletePost,
  deleteResearch,
  draftAllAnalyses,
  draftAnalysis,
  draftComparison,
  parseKeywords,
  ResearchError,
  saveAnalysis,
  saveComparison,
  updateAccount,
  updatePost,
  updateResearch,
} from "@/lib/research/service";
import { collectCandidates, fetchRecentPosts, pickPost, selectCandidates } from "@/lib/research/api-mode";

async function uid() {
  const id = await getSessionUserId();
  if (!id) redirect("/login");
  return id;
}

function errorText(e: unknown): string {
  if (e instanceof AiError) return aiErrorMessage(e);
  if (e instanceof ResearchError) return e.message;
  console.error("[research-actions]", e instanceof Error ? e.message : "unknown error");
  return "うまくいきませんでした。もう一度お試しください。";
}

/** 画面内の戻り先だけを許可する（オープンリダイレクト対策） */
function safeBack(v: FormDataEntryValue | null, fallback: string): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/research") && !s.startsWith("//") ? s : fallback;
}

function withParam(path: string, key: "msg" | "error", value: string) {
  const [base, query = ""] = path.split("?");
  const sp = new URLSearchParams(query);
  sp.delete("msg");
  sp.delete("error");
  sp.set(key, value);
  return `${base}?${sp.toString()}`;
}

function refresh(researchId: string) {
  revalidatePath("/research");
  revalidatePath(`/research/${researchId}`, "layout");
}

export interface FormState {
  error?: string;
  ok?: string;
  /** 成功したらフォームを空に戻すためのキー */
  resetKey?: number;
  /** エラーのとき、入力した内容を消さずに戻す */
  values?: Record<string, string>;
}

function keep(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) out[k] = v;
  return out;
}

const optInt = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return undefined;
    const n = Number(v.replace(/[,，]/g, ""));
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) {
      ctx.addIssue({ code: "custom", message: "数は0以上の整数で入力してください" });
      return z.NEVER;
    }
    return n;
  });
const reqInt = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label}を入力してください（投稿を開いて見た数）`)
    .transform((v, ctx) => {
      const n = Number(v.replace(/[,，]/g, ""));
      if (!Number.isInteger(n) || n < 0 || n > 100_000_000) {
        ctx.addIssue({ code: "custom", message: `${label}は0以上の整数で入力してください` });
        return z.NEVER;
      }
      return n;
    });
const optDate = z
  .string()
  .optional()
  .transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined));
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);

/* ---------- 調査 ---------- */

const researchSchema = z.object({
  targetDesc: z.string().trim().min(1, "競合の対象を入力してください").max(300),
  keywords: z.string().max(1000).default("").transform(parseKeywords),
});

export async function createResearchAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const parsed = researchSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values: keep(fd) };
  if (!parsed.data.keywords.length) return { error: "検索キーワードを1つ以上入力してください", values: keep(fd) };
  const id = await createResearch(userId, parsed.data);
  revalidatePath("/research");
  redirect(`/research/${id}`);
}

export async function updateResearchAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const id = String(fd.get("researchId") ?? "");
  const parsed = researchSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values: keep(fd) };
  try {
    await updateResearch(userId, id, parsed.data);
  } catch (e) {
    return { error: errorText(e), values: keep(fd) };
  }
  refresh(id);
  return { ok: "保存しました" };
}

export async function deleteResearchAction(fd: FormData) {
  const userId = await uid();
  try {
    await deleteResearch(userId, String(fd.get("researchId") ?? ""));
  } catch (e) {
    redirect(withParam("/research", "error", errorText(e)));
  }
  revalidatePath("/research");
  redirect(withParam("/research", "msg", "競合分析を削除しました"));
}

/* ---------- アカウント ---------- */

const accountSchema = z.object({
  username: z.string().trim().min(1, "アカウント名を入力してください").max(200),
  followerCount: optInt,
  followerCountCheckedOn: optDate,
  biography: optText(1000),
  pinnedPostUrl: optText(500),
});

export async function addAccountAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const researchId = String(fd.get("researchId") ?? "");
  const parsed = accountSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values: keep(fd) };
  try {
    await addAccount(userId, researchId, parsed.data);
  } catch (e) {
    return { error: errorText(e), values: keep(fd) };
  }
  refresh(researchId);
  return { ok: "アカウントを追加しました", resetKey: Date.now() };
}

export async function updateAccountAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const parsed = accountSchema.omit({ username: true }).safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values: keep(fd) };
  try {
    const researchId = await updateAccount(userId, String(fd.get("accountId") ?? ""), parsed.data);
    refresh(researchId);
  } catch (e) {
    return { error: errorText(e), values: keep(fd) };
  }
  return { ok: "保存しました" };
}

export async function deleteAccountAction(fd: FormData) {
  const userId = await uid();
  const back = safeBack(fd.get("back"), "/research");
  try {
    const researchId = await deleteAccount(userId, String(fd.get("accountId") ?? ""));
    refresh(researchId);
  } catch (e) {
    redirect(withParam(back, "error", errorText(e)));
  }
  redirect(withParam(back, "msg", "アカウントを削除しました"));
}

/* ---------- 参考投稿 ---------- */

const postSchema = z.object({
  postUrl: z.string().trim().min(1, "投稿URLを入力してください").max(500),
  text: z.string().trim().min(1, "投稿の本文を貼り付けてください").max(10000),
  postedOn: optDate,
  likes: reqInt("いいね数"),
  replies: reqInt("返信数"),
  countsCheckedOn: optDate,
});

export async function addPostAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const parsed = postSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values: keep(fd) };
  try {
    await addPost(userId, String(fd.get("accountId") ?? ""), parsed.data);
  } catch (e) {
    return { error: errorText(e), values: keep(fd) };
  }
  refresh(String(fd.get("researchId") ?? ""));
  return { ok: "参考投稿を追加しました", resetKey: Date.now() };
}

export async function updatePostAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const parsed = postSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values: keep(fd) };
  try {
    const researchId = await updatePost(userId, String(fd.get("postId") ?? ""), parsed.data);
    refresh(researchId);
  } catch (e) {
    return { error: errorText(e), values: keep(fd) };
  }
  return { ok: "保存しました" };
}

export async function deletePostAction(fd: FormData) {
  const userId = await uid();
  const back = safeBack(fd.get("back"), "/research");
  try {
    const researchId = await deletePost(userId, String(fd.get("postId") ?? ""));
    refresh(researchId);
  } catch (e) {
    redirect(withParam(back, "error", errorText(e)));
  }
  redirect(withParam(back, "msg", "参考投稿を削除しました"));
}

/* ---------- 投稿ごとの分析 ---------- */

export async function draftAnalysisAction(fd: FormData) {
  const userId = await uid();
  const back = safeBack(fd.get("back"), "/research");
  const researchId = String(fd.get("researchId") ?? "");
  let msg: string;
  try {
    await draftAnalysis(userId, String(fd.get("postId") ?? ""));
    msg = "AIの下書きを作りました。内容を確かめて、直してから保存してください";
  } catch (e) {
    await goToManualAi(e, "research.draftAnalysis", { postId: String(fd.get("postId") ?? ""), researchId, back });
    redirect(withParam(back, "error", errorText(e)));
  }
  refresh(researchId);
  redirect(withParam(back, "msg", msg));
}

export async function draftAllAnalysesAction(fd: FormData) {
  const userId = await uid();
  const researchId = String(fd.get("researchId") ?? "");
  const back = `/research/${researchId}/analysis`;
  let n = 0;
  let error: string | null = null;
  try {
    n = await draftAllAnalyses(userId, researchId);
  } catch (e) {
    await goToManualAi(e, "research.draftAll", { researchId });
    error = errorText(e);
  }
  refresh(researchId);
  if (error) redirect(withParam(back, "error", error));
  redirect(withParam(back, "msg", n ? `${n}件の下書きを作りました。1件ずつ確かめて、「なぜ最後まで読んだか」を書いてください` : "下書きが必要な投稿はありません"));
}

const analysisSchema = z.object({
  hook: z.string().max(500),
  structure: z.array(z.object({ role: z.string().max(100), device: z.string().max(500), text_excerpt: z.string().max(200).optional() })).max(12),
  funnelPlacement: z.string().max(500),
  funnelCta: z.string().max(500),
  funnelLinkTarget: z.string().max(500),
  funnelOffer: z.string().max(500),
  funnelVerified: z.boolean(),
  insightFact: z.string().max(1000),
  insightReason: z.string().max(1000),
  insightIfMe: z.string().max(1000),
  whyReadToEnd: z.string().max(1000),
  pattern: z.string().nullable(),
});

export type AnalysisSaveState = FormState;

export async function saveAnalysisAction(_prev: AnalysisSaveState, fd: FormData): Promise<AnalysisSaveState> {
  const userId = await uid();
  const postId = String(fd.get("postId") ?? "");
  let structure: unknown = [];
  try {
    structure = JSON.parse(String(fd.get("structure") ?? "[]"));
  } catch {
    return { error: "投稿の構成を読み取れませんでした" };
  }
  const parsed = analysisSchema.safeParse({
    hook: String(fd.get("hook") ?? ""),
    structure,
    funnelPlacement: String(fd.get("funnelPlacement") ?? ""),
    funnelCta: String(fd.get("funnelCta") ?? ""),
    funnelLinkTarget: String(fd.get("funnelLinkTarget") ?? ""),
    funnelOffer: String(fd.get("funnelOffer") ?? ""),
    funnelVerified: fd.get("funnelVerified") === "on",
    insightFact: String(fd.get("insightFact") ?? ""),
    insightReason: String(fd.get("insightReason") ?? ""),
    insightIfMe: String(fd.get("insightIfMe") ?? ""),
    whyReadToEnd: String(fd.get("whyReadToEnd") ?? ""),
    pattern: (fd.get("pattern") as string) || null,
  });
  if (!parsed.success) return { error: "入力が長すぎる項目があります" };
  let researchId: string;
  let missing: string[];
  try {
    ({ researchId, missing } = await saveAnalysis(userId, postId, parsed.data));
  } catch (e) {
    return { error: errorText(e) };
  }
  refresh(researchId);
  const msg = missing.length ? "途中まで保存しました" : "保存しました。この投稿の分析は完成です";
  if (fd.get("intent") === "list") redirect(`/research/${researchId}/analysis?msg=${encodeURIComponent(msg)}`);
  redirect(`/research/${researchId}/analysis/${postId}?msg=${encodeURIComponent(msg)}`);
}

export async function compareAnalysisAction(fd: FormData) {
  const userId = await uid();
  const back = safeBack(fd.get("back"), "/research");
  try {
    await compareAnalysisWithAi(userId, String(fd.get("postId") ?? ""));
  } catch (e) {
    await goToManualAi(e, "research.compareAnalysis", { postId: String(fd.get("postId") ?? ""), researchId: String(fd.get("researchId") ?? ""), back });
    redirect(withParam(back, "error", errorText(e)));
  }
  refresh(String(fd.get("researchId") ?? ""));
  redirect(withParam(back, "msg", "AIの見立てを作りました。自分の分析と見比べてみてください"));
}

/* ---------- 横断比較 ---------- */

export async function draftComparisonAction(fd: FormData) {
  const userId = await uid();
  const researchId = String(fd.get("researchId") ?? "");
  const back = `/research/${researchId}/compare`;
  try {
    await draftComparison(userId, researchId);
  } catch (e) {
    await goToManualAi(e, "research.draftComparison", { researchId });
    redirect(withParam(back, "error", errorText(e)));
  }
  refresh(researchId);
  redirect(withParam(back, "msg", "AIの下書きを作りました。根拠の投稿を確かめて、直してから確定してください"));
}

const pointSchema = z.object({ point: z.string().max(1000), evidence: z.array(z.string().max(600)).max(20) });
const comparisonSchema = z.object({
  common: z.array(pointSchema).max(10),
  differences: z.array(pointSchema).max(10),
  borrow: z.object({ pattern: z.string().max(300), reason: z.string().max(1000), evidence: z.array(z.string().max(600)).max(20) }),
  gaps: z.array(pointSchema).max(10),
});

export async function saveComparisonAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const researchId = String(fd.get("researchId") ?? "");
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("content") ?? "{}"));
  } catch {
    return { error: "内容を読み取れませんでした" };
  }
  const parsed = comparisonSchema.safeParse(raw);
  if (!parsed.success) return { error: "入力が長すぎる項目があります" };
  const finalize = fd.get("intent") === "finalize";
  try {
    await saveComparison(userId, researchId, parsed.data, { finalize });
  } catch (e) {
    return { error: errorText(e) };
  }
  refresh(researchId);
  revalidatePath("/drafts/new");
  const msg = finalize ? "横断比較を確定しました。CSV・xlsx に書き出せます" : "保存しました（まだ確定していません）";
  redirect(`/research/${researchId}/compare?msg=${encodeURIComponent(msg)}`);
}

export async function compareComparisonAction(fd: FormData) {
  const userId = await uid();
  const researchId = String(fd.get("researchId") ?? "");
  const back = `/research/${researchId}/compare`;
  try {
    await compareComparisonWithAi(userId, researchId);
  } catch (e) {
    await goToManualAi(e, "research.compareComparison", { researchId });
    redirect(withParam(back, "error", errorText(e)));
  }
  refresh(researchId);
  redirect(withParam(back, "msg", "AIの見立てを作りました。自分の横断比較と見比べてみてください"));
}

/* ---------- APIモード（M5） ---------- */

export async function collectCandidatesAction(fd: FormData) {
  const userId = await uid();
  const researchId = String(fd.get("researchId") ?? "");
  const back = `/research/${researchId}/candidates`;
  let msg: string;
  try {
    const r = await collectCandidates(userId, researchId);
    const parts = [`${r.candidates}アカウントの候補が見つかりました（検索${r.queries}回のうち${r.fromCache}回はキャッシュを使用）`];
    if (r.ownOnly) parts.push("自分の投稿しか見つかりませんでした。Metaの審査で threads_keyword_search が承認されるまでは、自分の投稿しか検索できません");
    if (r.emptyKeywords.length) parts.push(`0件のキーワード: ${r.emptyKeywords.join("、")}（言葉を短くするか、別の言い方を試してください）`);
    if (r.stoppedReason) parts.push(`途中で止まりました: ${r.stoppedReason}`);
    msg = parts.join("\n");
  } catch (e) {
    redirect(withParam(back, "error", errorText(e)));
  }
  refresh(researchId);
  revalidatePath(back);
  redirect(withParam(back, "msg", msg));
}

export async function selectCandidatesAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const researchId = String(fd.get("researchId") ?? "");
  const ids = fd.getAll("accountId").map(String);
  let total: number;
  try {
    total = await selectCandidates(userId, researchId, ids);
  } catch (e) {
    return { error: errorText(e) };
  }
  refresh(researchId);
  redirect(`/research/${researchId}?msg=${encodeURIComponent(`${total}アカウントを選びました。アカウントごとに最近の投稿を取得して、参考投稿を選んでください`)}`);
}

export async function fetchRecentPostsAction(fd: FormData) {
  const userId = await uid();
  const researchId = String(fd.get("researchId") ?? "");
  const back = safeBack(fd.get("back"), `/research/${researchId}`);
  let n: number;
  try {
    n = await fetchRecentPosts(userId, String(fd.get("accountId") ?? ""));
  } catch (e) {
    redirect(withParam(back, "error", errorText(e)));
  }
  refresh(researchId);
  redirect(withParam(back, "msg", `最近の投稿を${n}件取得しました。反応が取れている投稿を選び、いいね数・返信数を入力してください`));
}

const pickSchema = z.object({
  hitId: z.string().min(1),
  likes: reqInt("いいね数"),
  replies: reqInt("返信数"),
  countsCheckedOn: optDate,
});

export async function pickPostAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const userId = await uid();
  const parsed = pickSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values: keep(fd) };
  try {
    await pickPost(userId, String(fd.get("accountId") ?? ""), parsed.data);
  } catch (e) {
    return { error: errorText(e), values: keep(fd) };
  }
  refresh(String(fd.get("researchId") ?? ""));
  return { ok: "参考投稿にしました" };
}

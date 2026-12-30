"use server";

import { goToManualAi } from "./ai-flow";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSessionUserId } from "@/lib/auth/session";
import { generateDraftBatch, getCheckContext, regenerateDraft, rewriteDraft } from "@/lib/drafts/service";
import { humanizeBatch, revertNatural } from "@/lib/drafts/humanize";
import { aiErrorMessage, AiError } from "@/lib/ai/errors";
import { runChecks, type CheckResult } from "@/lib/checks";
import { firstLine, THREADS_TEXT_LIMIT, threadsLength } from "@/lib/checks/text";
import { cancelSchedule, retrySchedule, ScheduleError, scheduleDraft } from "@/lib/publishing/schedule";
import { zonedInputToUtc } from "@/lib/time";
import { generateWeekPlan, scheduleWeekPlan } from "@/lib/drafts/week";
import type { PatternKey } from "@/lib/patterns";

async function uid() {
  const id = await getSessionUserId();
  if (!id) redirect("/login");
  return id;
}

function errorText(e: unknown, fallback = "うまくいきませんでした。もう一度お試しください。") {
  if (e instanceof AiError) return aiErrorMessage(e);
  if (e instanceof ScheduleError) return e.message;
  if (e instanceof Error && /[ぁ-んァ-ン一-龥]/.test(e.message)) return e.message;
  console.error("[draft-actions]", e instanceof Error ? e.message : "unknown error");
  return fallback;
}

/* ---------- 5パターン生成 ---------- */

const inputSchema = z.object({
  theme: z.string().trim().min(1, "テーマを入力してください").max(200),
  concern: z.string().trim().min(1, "ターゲットの悩みを入力してください").max(500),
  message: z.string().trim().min(1, "伝えたいことを入力してください").max(500),
  experience: z.string().trim().max(1000).optional().transform((v) => v || undefined),
  offer: z.string().trim().max(300).optional().transform((v) => v || undefined),
  focus: z.string().trim().max(600).optional().transform((v) => v || undefined),
  researchId: z.string().optional().transform((v) => v || undefined),
  reportId: z.string().optional().transform((v) => v || undefined),
});

export interface GenerateState {
  error?: string;
}

export async function generateDraftsAction(_prev: GenerateState, formData: FormData): Promise<GenerateState> {
  const userId = await uid();
  const parsed = inputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "入力を確認してください" };
  const concept = await prisma.conceptProfile.findUnique({ where: { userId } });
  if (!concept) return { error: "先にアカウント設計を設定してください" };
  const { researchId, reportId, ...input } = parsed.data;
  let batchId: string;
  try {
    batchId = await generateDraftBatch(userId, input, { researchId, reportId });
  } catch (e) {
    await goToManualAi(e, "drafts.generate", { input, opts: { researchId, reportId } });
    return { error: errorText(e) };
  }
  revalidatePath("/drafts");
  redirect(`/drafts/batch/${batchId}`);
}

export async function regenerateDraftAction(formData: FormData) {
  const userId = await uid();
  const draftId = String(formData.get("draftId") ?? "");
  const back = String(formData.get("back") ?? "/drafts");
  let error: string | null = null;
  try {
    await regenerateDraft(userId, draftId);
  } catch (e) {
    await goToManualAi(e, "drafts.regenerate", { draftId, back });
    error = errorText(e);
  }
  revalidatePath(back);
  redirect(error ? `${back}?error=${encodeURIComponent(error)}` : back);
}

/* ---------- 1週間分の投稿プラン ---------- */

const weekSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "開始日を選んでください"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "投稿する時刻を選んでください"),
  perDay: z.enum(["1", "2"]).default("1"),
  time2: z.string().regex(/^\d{2}:\d{2}$/, "2回目の投稿時刻を選んでください").optional(),
  offerCount: z.enum(["1", "2"], { message: "案件に誘導する回数を選んでください" }).transform((v) => Number(v) as 1 | 2),
  offer: z.string().trim().min(1, "誘導する案件を入力してください").max(500),
  topics: z.string().trim().max(500).optional().transform((v) => v || undefined),
});

export async function generateWeekAction(_prev: GenerateState, formData: FormData): Promise<GenerateState> {
  const userId = await uid();
  const parsed = weekSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "入力を確認してください" };
  const concept = await prisma.conceptProfile.findUnique({ where: { userId } });
  if (!concept) return { error: "先にアカウント設計を設定してください" };
  const { perDay, time2, ...rest } = parsed.data;
  if (perDay === "2" && !time2) return { error: "2回目の投稿時刻を選んでください" };
  if (perDay === "2" && time2 === rest.time) return { error: "1回目と2回目は、別の時刻にしてください" };
  // 早いほうを1回目にする
  const [first, second] = perDay === "2" ? [rest.time, time2!].sort() : [rest.time, undefined];
  const input = { ...rest, time: first, ...(second ? { time2: second } : {}) };
  let batchId: string;
  try {
    batchId = await generateWeekPlan(userId, input);
  } catch (e) {
    await goToManualAi(e, "drafts.week", { input });
    return { error: errorText(e) };
  }
  revalidatePath("/drafts");
  redirect(`/drafts/week/${batchId}`);
}

export async function scheduleWeekAction(formData: FormData) {
  const userId = await uid();
  const batchId = String(formData.get("batchId") ?? "");
  const back = `/drafts/week/${batchId}`;
  let query: string;
  try {
    const r = await scheduleWeekPlan(userId, batchId);
    const skipped = r.skipped.map((s) => `${s.label}: ${s.reason}`).join("／");
    query = `scheduled=${r.scheduled}${skipped ? `&skipped=${encodeURIComponent(skipped)}` : ""}`;
  } catch (e) {
    query = `error=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath(back);
  revalidatePath("/schedule");
  revalidatePath("/dashboard");
  redirect(`${back}?${query}`);
}

/* ---------- AIっぽさをまとめて直す ---------- */

const draftsPath = (formData: FormData) => {
  const b = String(formData.get("back") ?? "");
  return /^\/drafts\/(week|batch)\/[\w-]+$/.test(b) ? b : "/drafts";
};

export async function humanizeBatchAction(formData: FormData) {
  const userId = await uid();
  const batchId = String(formData.get("batchId") ?? "");
  const back = draftsPath(formData);
  let query: string;
  try {
    const r = await humanizeBatch(userId, batchId);
    query = `natural=${r.changed}&unscheduled=${r.unscheduled}`;
  } catch (e) {
    await goToManualAi(e, "drafts.humanize", { batchId, back });
    query = `error=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath("/", "layout");
  redirect(`${back}?${query}`);
}

export async function revertNaturalAction(formData: FormData) {
  const userId = await uid();
  const back = draftsPath(formData);
  const n = await revertNatural(userId, String(formData.get("batchId") ?? ""));
  revalidatePath("/", "layout");
  redirect(`${back}?reverted=${n}`);
}

/* ---------- 編集・再指示 ---------- */

const editSchema = z.object({
  draftId: z.string().min(1),
  body: z.string().max(5000),
  continuation: z.array(z.string().max(5000)).max(10),
  ctaText: z.string().max(300),
  isMadeWithAi: z.boolean(),
});
export type DraftEdit = z.infer<typeof editSchema>;

async function loadEditable(userId: string, draftId: string) {
  const draft = await prisma.postDraft.findFirst({ where: { id: draftId, userId }, include: { schedule: true } });
  if (!draft) throw new ScheduleError("投稿案が見つかりません");
  if (draft.status === "published") throw new ScheduleError("公開済みの投稿案は編集できません");
  if (draft.schedule && ["publishing"].includes(draft.schedule.status)) throw new ScheduleError("公開処理中のため編集できません");
  if (draft.status === "scheduled") throw new ScheduleError("予約中の投稿案は編集できません。予約を取り消してから直してください");
  return draft;
}

async function saveEdit(userId: string, edit: DraftEdit): Promise<CheckResult[]> {
  const draft = await loadEditable(userId, edit.draftId);
  const continuation = edit.continuation.map((c) => c.trim()).filter(Boolean);
  const body = edit.body.trim();
  if (!body) throw new ScheduleError("本文が空です");
  const checks = runChecks(
    { pattern: draft.pattern as PatternKey, body, continuation, ctaType: draft.ctaType, ctaStrength: draft.ctaStrength, ctaText: edit.ctaText },
    await getCheckContext(userId),
  );
  await prisma.postDraft.update({
    where: { id: draft.id },
    data: {
      body,
      hook: firstLine(body),
      continuation,
      ctaText: edit.ctaText.trim(),
      isMadeWithAi: edit.isMadeWithAi,
      checks: checks as unknown as Prisma.InputJsonValue,
      status: draft.status === "failed" ? "draft" : draft.status,
    },
  });
  return checks;
}

export type SaveResult = { ok: true; checks: CheckResult[] } | { ok: false; error: string };

export async function saveDraftAction(edit: DraftEdit): Promise<SaveResult> {
  const userId = await uid();
  const parsed = editSchema.safeParse(edit);
  if (!parsed.success) return { ok: false, error: "入力を確認してください" };
  try {
    const checks = await saveEdit(userId, parsed.data);
    revalidatePath(`/drafts/${edit.draftId}`);
    return { ok: true, checks };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
}

export type RewriteResult =
  | { ok: true; body: string; continuation: string[]; ctaText: string; changeNote: string; checks: CheckResult[] }
  | { ok: false; error: string };

const INSTRUCTIONS = ["もっと短く", "共感を強く", "フックを強く", "具体例を足す"] as const;
const NATURAL_CHIP = "AIっぽさを消す";
const NATURAL_INSTRUCTION =
  "AIっぽさを消して、本人が書いたような自然な文にする。上の「AIっぽさを消す」のルール全部に照らして、文の順番・長さ・始め方・しめ方から書き直す（「元の文を残す」より優先）。話の中身とねらいは変えず、ない体験や数字は足さない";

export async function rewriteDraftAction(edit: DraftEdit, instruction: string): Promise<RewriteResult> {
  const userId = await uid();
  const parsed = editSchema.safeParse(edit);
  const ins = instruction.trim().slice(0, 200);
  if (!parsed.success || !ins) return { ok: false, error: "入力を確認してください" };
  const instructionText = (INSTRUCTIONS as readonly string[]).includes(ins) ? ins : ins === NATURAL_CHIP ? NATURAL_INSTRUCTION : `ユーザーの指示: ${ins}`;
  try {
    const draft = await loadEditable(userId, edit.draftId);
    const r = await rewriteDraft(
      userId,
      { pattern: draft.pattern as PatternKey, body: edit.body, continuation: edit.continuation, ctaText: edit.ctaText, emphasisNote: draft.emphasisNote, aim: draft.aim, ctaType: draft.ctaType },
      instructionText,
    );
    // 書き換えは画面に反映するだけ。保存はユーザーが「保存」したとき
    return { ok: true, body: r.draft.body, continuation: r.draft.continuation, ctaText: r.draft.cta.text, changeNote: r.changeNote, checks: r.checks };
  } catch (e) {
    await goToManualAi(e, "drafts.rewrite", { edit: parsed.data, instruction: instructionText });
    return { ok: false, error: errorText(e) };
  }
}

/* ---------- 承認・予約 ---------- */

export async function scheduleDraftAction(edit: DraftEdit, runAtLocal: string): Promise<{ ok: false; error: string } | { ok: true }> {
  const userId = await uid();
  const parsed = editSchema.safeParse(edit);
  if (!parsed.success) return { ok: false, error: "入力を確認してください" };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(runAtLocal)) return { ok: false, error: "予約日時を選んでください" };
  const parts = [edit.body, ...edit.continuation].filter((t) => t.trim());
  if (parts.some((t) => threadsLength(t.trim()) > THREADS_TEXT_LIMIT)) return { ok: false, error: "500文字を超える部分があります。「続きに分ける」を押してください" };
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
    await saveEdit(userId, parsed.data);
    await scheduleDraft(userId, edit.draftId, zonedInputToUtc(runAtLocal, user.timezone));
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
  revalidatePath("/schedule");
  revalidatePath("/dashboard");
  revalidatePath(`/drafts/${edit.draftId}`);
  return { ok: true };
}

export async function cancelScheduleAction(formData: FormData) {
  const userId = await uid();
  const id = String(formData.get("scheduleId") ?? "");
  const back = String(formData.get("back") ?? "/schedule?view=list");
  let error: string | null = null;
  try {
    await cancelSchedule(userId, id);
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath("/schedule");
  revalidatePath("/dashboard");
  redirect(error ? `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}` : back);
}

export async function retryScheduleAction(formData: FormData) {
  const userId = await uid();
  const id = String(formData.get("scheduleId") ?? "");
  let error: string | null = null;
  try {
    await retrySchedule(userId, id);
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath("/schedule");
  redirect(error ? `/schedule?view=list&error=${encodeURIComponent(error)}` : "/schedule?view=list&retried=1");
}

export async function markNotificationsReadAction() {
  const userId = await uid();
  await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/dashboard");
}

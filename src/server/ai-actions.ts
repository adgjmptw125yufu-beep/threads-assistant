"use server";

import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSessionUserId } from "@/lib/auth/session";
import { parsePastedJson } from "@/lib/ai/manual";
import { AI_TASKS } from "@/lib/ai/registry";
import { resumeBack, resumeWithAnswer, type Resume } from "./ai-resume";

async function uid() {
  const id = await getSessionUserId();
  if (!id) redirect("/login");
  return id;
}

export interface AnswerState {
  error?: string;
  text?: string;
}

/** AIの回答を貼り戻す: JSONを取り出して形を確かめ、止まっていた処理を続ける */
export async function submitAiAnswerAction(_prev: AnswerState, fd: FormData): Promise<AnswerState> {
  const userId = await uid();
  const id = String(fd.get("requestId") ?? "");
  const text = String(fd.get("answer") ?? "").slice(0, 200_000);
  const req = await prisma.aiRequest.findFirst({ where: { id, userId } });
  if (!req) return { error: "依頼が見つかりません" };
  if (req.status !== "pending") return { error: "この依頼はもう終わっています" };

  const parsed = parsePastedJson(text);
  if (!parsed.ok) return { error: parsed.error, text };
  const schema = AI_TASKS[req.task]?.schema;
  if (schema) {
    const check = schema.safeParse(parsed.value);
    if (!check.success) {
      const issue = check.error.issues[0];
      const where = issue?.path?.length ? `「${issue.path.join(".")}」` : "";
      return {
        error: `回答の形が指示と違います${where ? `（${where}のところ）` : ""}。claude.ai に「指示のJSONの形どおりに、もう一度出力してください」と送って、新しい回答を貼り付けてください`,
        text,
      };
    }
  }
  await prisma.aiRequest.update({ where: { id }, data: { status: "done", answer: parsed.value as Prisma.InputJsonValue, answeredAt: new Date() } });
  redirect(await resumeWithAnswer(userId, req, parsed.value));
}

/** 依頼をやめる */
export async function cancelAiRequestAction(fd: FormData) {
  const userId = await uid();
  const id = String(fd.get("requestId") ?? "");
  const req = await prisma.aiRequest.findFirst({ where: { id, userId } });
  if (req?.status === "pending") await prisma.aiRequest.update({ where: { id }, data: { status: "canceled" } });
  redirect(resumeBack((req?.resume as Resume | null) ?? null));
}

import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isManualPending } from "@/lib/ai/manual";
import type { ResumeAction } from "./ai-resume";

/**
 * AIを使う操作の catch で最初に呼ぶ。コピー＆貼り付けモードで止まったのなら、
 * 続きの処理を保存して、依頼文の画面（/ai/[id]）へ移る。そうでなければ何もしない。
 */
export async function goToManualAi(e: unknown, action: ResumeAction, args: Record<string, unknown>): Promise<void> {
  if (!isManualPending(e)) return;
  await prisma.aiRequest.update({ where: { id: e.requestId }, data: { resume: { action, args } as unknown as Prisma.InputJsonValue } });
  redirect(`/ai/${e.requestId}`);
}

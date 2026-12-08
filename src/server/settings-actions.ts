"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { destroySession, getSessionUserId } from "@/lib/auth/session";
import { isValidTimeZone } from "@/lib/time";
import { deleteAllUserData, revokeConnection } from "@/lib/account-deletion";

async function uid() {
  const id = await getSessionUserId();
  if (!id) redirect("/login");
  return id;
}

const prefsSchema = z.object({
  timezone: z.string().refine(isValidTimeZone, "タイムゾーンが正しくありません"),
  assistMode: z.enum(["learning", "quick"]),
  notifyEmail: z
    .string()
    .trim()
    .max(254)
    .transform((v) => v || null)
    .pipe(z.string().email("メールアドレスの形式が正しくありません").nullable()),
});

export interface PrefsState {
  error?: string;
  saved?: boolean;
}

export async function savePreferences(_prev: PrefsState, formData: FormData): Promise<PrefsState> {
  const userId = await uid();
  const parsed = prefsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "入力を確認してください" };
  await prisma.user.update({ where: { id: userId }, data: parsed.data });
  revalidatePath("/settings");
  return { saved: true };
}

/** 連携解除: トークンを削除する（分析データは残る） */
export async function disconnectAccount() {
  const userId = await uid();
  const acc = await prisma.threadsAccount.findUnique({ where: { userId } });
  if (acc) await revokeConnection(acc.threadsUserId);
  revalidatePath("/", "layout");
  redirect("/settings?disconnected=1");
}

/** すべてのデータを削除してログアウトする */
export async function deleteMyData(formData: FormData) {
  const userId = await uid();
  const acc = await prisma.threadsAccount.findUnique({ where: { userId } });
  if (!acc || formData.get("confirm") !== acc.username) redirect("/settings?deleteError=1");
  await deleteAllUserData(acc.threadsUserId);
  await destroySession();
  redirect("/login");
}

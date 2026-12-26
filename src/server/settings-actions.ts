"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { destroySession, getSessionUserId } from "@/lib/auth/session";
import { ThreadsApiError } from "@/lib/threads";
import { markNeedsReauthIfNeeded, refreshProfile } from "@/lib/threads/tokens";
import { isValidTimeZone } from "@/lib/time";
import { deleteAllUserData, revokeConnection } from "@/lib/account-deletion";
import { hasApiScopes } from "@/lib/research/api-mode";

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

/** Threadsで変えた名前・アイコン・ユーザーネームを、いま取り直す */
export async function refreshProfileAction() {
  const userId = await uid();
  let result = "ok";
  try {
    await refreshProfile(userId);
  } catch (e) {
    if (!(e instanceof ThreadsApiError)) throw e;
    await markNeedsReauthIfNeeded(userId, e);
    result = e.needsReauth ? "reauth" : "error";
  }
  revalidatePath("/", "layout");
  redirect(`/dashboard?profile=${result}`);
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

/**
 * 競合分析の取得モード（仕様 3.3）。api は threads_keyword_search と threads_profile_discovery が
 * 審査で承認されてから使う。承認されたかどうかは API から分からないため、本人が切り替える。
 */
export async function setFetchModeAction(formData: FormData) {
  const userId = await uid();
  const mode = formData.get("mode") === "api" ? "api" : "manual";
  const acc = await prisma.threadsAccount.findUnique({ where: { userId } });
  if (!acc) redirect("/settings?modeError=" + encodeURIComponent("Threadsアカウントを連携してください"));
  if (mode === "api" && !hasApiScopes(acc.scopes)) {
    redirect("/settings?modeError=" + encodeURIComponent("キーワード検索・プロフィール取得の権限がありません。再連携してから切り替えてください"));
  }
  await prisma.threadsAccount.update({ where: { id: acc.id }, data: { fetchMode: mode } });
  revalidatePath("/", "layout");
  redirect("/settings?modeSaved=1");
}

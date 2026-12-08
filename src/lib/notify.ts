import { prisma } from "@/lib/db";

/**
 * 通知: 画面上の通知（Notification）＋ 任意でメール。
 * メールは RESEND_API_KEY と EMAIL_FROM が設定され、ユーザーが通知メールを登録しているときだけ送る。
 */
export async function notify(userId: string, kind: string, message: string, link?: string) {
  await prisma.notification.create({ data: { userId, kind, message, link: link ?? null } });
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { notifyEmail: true } });
  if (!user?.notifyEmail) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: user.notifyEmail,
        subject: "【Threads運用アシスタント】お知らせ",
        text: `${message}${link ? `\n\n${process.env.APP_URL ?? ""}${link}` : ""}`,
      }),
    });
  } catch (e) {
    console.error("[notify] email failed:", e instanceof Error ? e.message : e);
  }
}

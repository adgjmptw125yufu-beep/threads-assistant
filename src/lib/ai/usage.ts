import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "@/lib/db";
import { AiError } from "./errors";
import { aiProvider } from "./provider";

/** ユーザーのタイムゾーンでの「今日」（DBの @db.Date 用に UTC 0時で表す） */
export function todayInTz(tz: string, now = new Date()): Date {
  return new Date(`${formatInTimeZone(now, tz, "yyyy-MM-dd")}T00:00:00Z`);
}

/**
 * AI呼び出しの1日の上限（仕様 10章）。呼び出しの前に1回分を確保する。
 * 上限を超えていたら AiError("limit")。
 */
export async function consumeAiQuota(userId: string, count = 1): Promise<{ used: number; limit: number }> {
  // コピー＆貼り付けモードはAPIを使わない（費用がかからない）ので数えない
  if (aiProvider() === "manual") return { used: 0, limit: Infinity };
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, aiDailyLimit: true } });
  const date = todayInTz(user.timezone);
  const row = await prisma.aiUsage.upsert({
    where: { userId_date: { userId, date } },
    create: { userId, date, count },
    update: { count: { increment: count } },
  });
  if (row.count > user.aiDailyLimit) {
    await prisma.aiUsage.update({ where: { id: row.id }, data: { count: { decrement: count } } });
    throw new AiError("limit", "daily AI limit reached");
  }
  return { used: row.count, limit: user.aiDailyLimit };
}

export async function aiUsageToday(userId: string): Promise<{ used: number; limit: number }> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, aiDailyLimit: true } });
  const row = await prisma.aiUsage.findUnique({ where: { userId_date: { userId, date: todayInTz(user.timezone) } } });
  return { used: row?.count ?? 0, limit: user.aiDailyLimit };
}

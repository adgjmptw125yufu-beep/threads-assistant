import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { loadAnalyzedPosts, loadDaily } from "./data";

/** 分析画面の期間（7日／30日／90日） */
export const PERIODS = [7, 30, 90] as const;
export type PeriodDays = (typeof PERIODS)[number];

export function parsePeriod(v: string | undefined): PeriodDays {
  const n = Number(v);
  return (PERIODS as readonly number[]).includes(n) ? (n as PeriodDays) : 30;
}

/** 今日を含む直近 days 日（ユーザーのタイムゾーン）。比べるために、その前の同じ長さの期間のデータも読む */
export async function loadInsightsView(userId: string, tz: string, days: PeriodDays, now = new Date()) {
  const todayStart = fromZonedTime(`${formatInTimeZone(now, tz, "yyyy-MM-dd")}T00:00:00`, tz);
  const end = new Date(todayStart.getTime() + 86_400_000);
  const start = new Date(end.getTime() - days * 86_400_000);
  const since = new Date(start.getTime() - days * 86_400_000);
  const [posts, daily] = await Promise.all([loadAnalyzedPosts(userId, { since }), loadDaily(userId, { since: new Date(since.getTime() - 86_400_000) })]);
  return { posts, daily, start, end };
}

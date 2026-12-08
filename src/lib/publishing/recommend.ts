import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/db";
import { engagementRate, hasEnoughViews } from "@/lib/metrics";

export interface SlotSuggestion {
  /** UTC */
  at: Date;
  label: string;
  reason: string;
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
/** データが少ないときの初期候補（通勤・昼休み・夜） */
export const DEFAULT_SLOTS: { hour: number; minute: number }[] = [
  { hour: 7, minute: 30 },
  { hour: 12, minute: 15 },
  { hour: 21, minute: 0 },
];
export const MIN_POSTS_FOR_TIMING = 10;

/** tz での「曜日・時:分」の次の発生時刻（now より後） */
export function nextOccurrence(now: Date, tz: string, hour: number, minute: number, weekday?: number): Date {
  for (let d = 0; d <= 7; d++) {
    const day = new Date(now.getTime() + d * 86_400_000);
    const ymd = formatInTimeZone(day, tz, "yyyy-MM-dd");
    const candidate = fromZonedTime(`${ymd}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`, tz);
    const wd = Number(formatInTimeZone(candidate, tz, "i")) % 7; // ISO 1=月..7=日 → 0=日
    if (candidate.getTime() > now.getTime() + 5 * 60_000 && (weekday === undefined || wd === weekday)) return candidate;
  }
  return new Date(now.getTime() + 86_400_000);
}

function labelOf(at: Date, tz: string) {
  const wd = WEEKDAYS[Number(formatInTimeZone(at, tz, "i")) % 7];
  return `${formatInTimeZone(at, tz, "M/d")}（${wd}）${formatInTimeZone(at, tz, "HH:mm")}`;
}

/**
 * おすすめの投稿時刻。自分の投稿が十分にあれば、反応が良かった曜日×時間帯を優先する（機能C）。
 */
export async function recommendSlots(userId: string, now = new Date()): Promise<SlotSuggestion[]> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, account: { select: { id: true } } } });
  const tz = user.timezone;
  const posts = user.account
    ? await prisma.ownPost.findMany({
        where: { accountId: user.account.id },
        orderBy: { postedAt: "desc" },
        take: 200,
        include: { metrics: { orderBy: { capturedAt: "desc" }, take: 1 } },
      })
    : [];

  const buckets = new Map<string, { weekday: number; hour: number; rates: number[] }>();
  for (const p of posts) {
    const m = p.metrics[0];
    if (!m || !hasEnoughViews(m)) continue;
    const r = engagementRate(m);
    if (r == null) continue;
    const weekday = Number(formatInTimeZone(p.postedAt, tz, "i")) % 7;
    const hour = Number(formatInTimeZone(p.postedAt, tz, "H"));
    const key = `${weekday}-${hour}`;
    const b = buckets.get(key) ?? { weekday, hour, rates: [] };
    b.rates.push(r);
    buckets.set(key, b);
  }
  const scored = [...buckets.values()]
    .filter((b) => b.rates.length >= 2)
    .map((b) => ({ ...b, avg: b.rates.reduce((a, x) => a + x, 0) / b.rates.length }))
    .sort((a, b) => b.avg - a.avg);

  const usable = posts.filter((p) => p.metrics[0] && hasEnoughViews(p.metrics[0])).length;
  if (usable >= MIN_POSTS_FOR_TIMING && scored.length) {
    return scored.slice(0, 3).map((b) => {
      const at = nextOccurrence(now, tz, b.hour, 0, b.weekday);
      return {
        at,
        label: labelOf(at, tz),
        reason: `${WEEKDAYS[b.weekday]}曜${b.hour}時台の平均エンゲージメント率 ${(b.avg * 100).toFixed(1)}%（${b.rates.length}件）`,
      };
    });
  }
  return DEFAULT_SLOTS.map((s) => nextOccurrence(now, tz, s.hour, s.minute))
    .sort((a, b) => a.getTime() - b.getTime())
    .map((at) => ({ at, label: labelOf(at, tz), reason: "初期のおすすめ（投稿データが増えると、反応が良かった曜日・時間に変わります）" }));
}

import { formatInTimeZone } from "date-fns-tz";
import { engagementRate, hasEnoughViews, replyRate, spreadRate, followerGrowth, type PostCounts } from "@/lib/metrics";
import { getPattern, PATTERN_KEYS, type PatternKey } from "@/lib/patterns";
import { firstLine, visibleLength } from "@/lib/checks/text";

/**
 * 分析画面と改善レポートで使う集計（仕様 7.3）。DBに触らない純粋関数にして、テストで結果を固定する。
 *
 * 集計のルール:
 * - 投稿の数字は「いちばん新しく保存した指標」を使う
 * - 率（エンゲージメント率など）は、表示回数100以上の投稿だけを合算して出す（合計の反応 ÷ 合計の表示回数）
 *   表示回数の少ない投稿の率に引っ張られないようにするため
 */
export interface AnalyzedPost {
  id: string;
  text: string;
  postedAt: Date;
  pattern: PatternKey | null;
  permalink?: string | null;
  m: PostCounts | null;
}

export interface Agg {
  posts: number;
  /** 率の計算に使った投稿数（表示回数100以上） */
  rated: number;
  totalViews: number;
  avgViews: number | null;
  engagementRate: number | null;
  replyRate: number | null;
  spreadRate: number | null;
}

const ZERO: PostCounts = { views: 0, likes: 0, replies: 0, reposts: 0, quotes: 0, shares: 0 };
const add = (a: PostCounts, b: PostCounts): PostCounts => ({
  views: a.views + b.views,
  likes: a.likes + b.likes,
  replies: a.replies + b.replies,
  reposts: a.reposts + b.reposts,
  quotes: a.quotes + b.quotes,
  shares: a.shares + b.shares,
});

export function aggregate(posts: AnalyzedPost[]): Agg {
  const measured = posts.filter((p) => p.m);
  const rated = measured.filter((p) => hasEnoughViews(p.m!));
  const pooled = rated.reduce((s, p) => add(s, p.m!), ZERO);
  const totalViews = measured.reduce((s, p) => s + p.m!.views, 0);
  return {
    posts: posts.length,
    rated: rated.length,
    totalViews,
    avgViews: measured.length ? totalViews / measured.length : null,
    engagementRate: rated.length ? engagementRate(pooled) : null,
    replyRate: rated.length ? replyRate(pooled) : null,
    spreadRate: rated.length ? spreadRate(pooled) : null,
  };
}

export const inRange = <T extends AnalyzedPost>(posts: T[], start: Date, end: Date): T[] =>
  posts.filter((p) => p.postedAt.getTime() >= start.getTime() && p.postedAt.getTime() < end.getTime());

export interface DailyRow {
  date: Date;
  followersCount: number | null;
}

export interface PeriodOverview {
  current: Agg & { followerGrowth: number | null; followersEnd: number | null };
  previous: Agg & { followerGrowth: number | null };
  /** 前の期間との差（率は差のポイント、それ以外は増減の割合） */
  change: { posts: number | null; avgViews: number | null; engagementRate: number | null; replyRate: number | null; followerGrowth: number | null };
}

/**
 * フォロワー数は「その日の朝の時点」の数として1日1行保存している（AccountDailyMetric.date は日付だけ）。
 * 期間 [start, end) の増加数 = end の日の数 − start の日の数。end の日がまだなければ、ある中でいちばん新しい日を使う。
 */
function dailyIn(daily: DailyRow[], start: Date, end: Date, tz: string) {
  const s = formatInTimeZone(start, tz, "yyyy-MM-dd");
  const e = formatInTimeZone(end, tz, "yyyy-MM-dd");
  return daily
    .filter((d) => {
      const day = formatInTimeZone(d.date, "UTC", "yyyy-MM-dd");
      return day >= s && day <= e;
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

const pct = (cur: number | null, prev: number | null) => (cur == null || prev == null || prev === 0 ? null : (cur - prev) / prev);
const diff = (cur: number | null, prev: number | null) => (cur == null || prev == null ? null : cur - prev);

/** 期間（start〜end）と、その直前の同じ長さの期間を比べる */
export function periodOverview(posts: AnalyzedPost[], daily: DailyRow[], start: Date, end: Date, tz = "UTC"): PeriodOverview {
  const len = end.getTime() - start.getTime();
  const prevStart = new Date(start.getTime() - len);
  const cur = aggregate(inRange(posts, start, end));
  const prev = aggregate(inRange(posts, prevStart, start));
  const curDaily = dailyIn(daily, start, end, tz);
  const prevDaily = dailyIn(daily, prevStart, start, tz);
  const curGrowth = followerGrowth(curDaily);
  const prevGrowth = followerGrowth(prevDaily);
  const known = curDaily.filter((d) => d.followersCount != null);
  return {
    current: { ...cur, followerGrowth: curGrowth, followersEnd: known.length ? known[known.length - 1].followersCount : null },
    previous: { ...prev, followerGrowth: prevGrowth },
    change: {
      posts: pct(cur.posts, prev.posts),
      avgViews: pct(cur.avgViews, prev.avgViews),
      engagementRate: diff(cur.engagementRate, prev.engagementRate),
      replyRate: diff(cur.replyRate, prev.replyRate),
      followerGrowth: diff(curGrowth, prevGrowth),
    },
  };
}

/* ---------- パターン別 ---------- */

export type GoalMetric = "views" | "engagementRate" | "replyRate" | "spreadRate" | "followerGrowth";
export const GOAL_LABEL: Record<GoalMetric, string> = {
  views: "表示回数",
  engagementRate: "エンゲージメント率",
  replyRate: "返信率",
  spreadRate: "拡散率",
  followerGrowth: "フォロワー増",
};

export interface GoalCheck {
  metric: GoalMetric;
  value: number | null;
  overall: number | null;
  /** good: 全体平均以上 / weak: 平均未満 / unknown: データ不足 */
  verdict: "good" | "weak" | "unknown";
}

export interface PatternRow extends Agg {
  pattern: PatternKey;
  /** 投稿した日のフォロワー増（翌日の数 − 当日の数）の平均 */
  followerDelta: number | null;
  goals: GoalCheck[];
}

/** 投稿した日（tz）のフォロワーの増え方 */
function followerDeltaByDay(daily: DailyRow[]): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const d of daily) if (d.followersCount != null) byDay.set(formatInTimeZone(d.date, "UTC", "yyyy-MM-dd"), d.followersCount);
  const out = new Map<string, number>();
  for (const [day, n] of byDay) {
    const next = formatInTimeZone(new Date(new Date(`${day}T00:00:00Z`).getTime() + 86_400_000), "UTC", "yyyy-MM-dd");
    if (byDay.has(next)) out.set(day, byDay.get(next)! - n);
  }
  return out;
}

/** パターンの目的に合った成果が出ているかを判定するのに必要な、率を出せた投稿の数 */
export const MIN_POSTS_FOR_VERDICT = 3;

export function patternBreakdown(posts: AnalyzedPost[], daily: DailyRow[], tz: string): PatternRow[] {
  const deltas = followerDeltaByDay(daily);
  const deltaOf = (list: AnalyzedPost[]) => {
    const vals = list.map((p) => deltas.get(formatInTimeZone(p.postedAt, tz, "yyyy-MM-dd"))).filter((v): v is number => v != null);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  };
  const overall = aggregate(posts);
  const overallDelta = deltaOf(posts);
  const overallOf = (m: GoalMetric) => (m === "views" ? overall.avgViews : m === "followerGrowth" ? overallDelta : overall[m]);

  return PATTERN_KEYS.map((key) => {
    const list = posts.filter((p) => p.pattern === key);
    const agg = aggregate(list);
    const followerDelta = deltaOf(list);
    const valueOf = (m: GoalMetric) => (m === "views" ? agg.avgViews : m === "followerGrowth" ? followerDelta : agg[m]);
    const goals = getPattern(key).goalMetrics.map((metric): GoalCheck => {
      const value = valueOf(metric);
      const base = overallOf(metric);
      const enough = agg.rated >= MIN_POSTS_FOR_VERDICT && value != null && base != null;
      return { metric, value, overall: base, verdict: !enough ? "unknown" : value! >= base! ? "good" : "weak" };
    });
    return { pattern: key, ...agg, followerDelta, goals };
  });
}

/* ---------- フック分析 ---------- */

export interface HookFeatures {
  length: number;
  question: boolean;
  number: boolean;
  scene: boolean;
}

const SCENE = /(朝|昼|夕方|夜|寝る前|起きた|通勤|電車|会議|デスク|仕事中|休み|帰り|湯船|お風呂|信号|エレベーター|週末|月曜|金曜|〜とき|ときに|した瞬間|ある日)/;

export function hookFeatures(text: string): HookFeatures {
  const hook = firstLine(text);
  return {
    length: visibleLength(hook),
    question: /[?？]\s*$|[かの][?？]?$|ませんか|ですか|どっち|何(分|年|回)/.test(hook),
    number: /[0-9０-９]|[一二三四五六七八九十百千万]+(つ|個|日|分|秒|回|年|割|倍|人|ステップ)/.test(hook),
    scene: SCENE.test(hook),
  };
}

export interface HookGroupStats {
  count: number;
  avgLength: number | null;
  question: number | null;
  number: number | null;
  scene: number | null;
}

function groupStats(list: AnalyzedPost[]): HookGroupStats {
  if (!list.length) return { count: 0, avgLength: null, question: null, number: null, scene: null };
  const f = list.map((p) => hookFeatures(p.text));
  const share = (k: "question" | "number" | "scene") => f.filter((x) => x[k]).length / f.length;
  return { count: list.length, avgLength: f.reduce((s, x) => s + x.length, 0) / f.length, question: share("question"), number: share("number"), scene: share("scene") };
}

export interface HookAnalysis {
  top: (AnalyzedPost & { rate: number; features: HookFeatures })[];
  bottom: (AnalyzedPost & { rate: number; features: HookFeatures })[];
  topStats: HookGroupStats;
  bottomStats: HookGroupStats;
}

/** エンゲージメント率の上位と下位（表示回数100以上の投稿から）を比べる */
export function hookAnalysis(posts: AnalyzedPost[], n = 5): HookAnalysis {
  const rated = posts
    .filter((p) => p.m && hasEnoughViews(p.m))
    .map((p) => ({ ...p, rate: engagementRate(p.m!)!, features: hookFeatures(p.text) }))
    .sort((a, b) => b.rate - a.rate);
  const k = Math.min(n, Math.floor(rated.length / 2));
  const top = rated.slice(0, k);
  const bottom = k ? rated.slice(-k).reverse() : [];
  return { top, bottom, topStats: groupStats(top), bottomStats: groupStats(bottom) };
}

/* ---------- 時間帯 ---------- */

export const WEEKDAYS_JA = ["月", "火", "水", "木", "金", "土", "日"];
/** 3時間ごとの時間帯（0-3時, 3-6時, …） */
export const HOUR_BUCKETS = [0, 3, 6, 9, 12, 15, 18, 21];

export interface HeatCell {
  weekday: number; // 0=月
  bucket: number; // HOUR_BUCKETS の index
  count: number;
  rate: number | null;
}

export function timingHeatmap(posts: AnalyzedPost[], tz: string): HeatCell[][] {
  const cells: { list: AnalyzedPost[] }[][] = WEEKDAYS_JA.map(() => HOUR_BUCKETS.map(() => ({ list: [] })));
  for (const p of posts) {
    if (!p.m || !hasEnoughViews(p.m)) continue;
    const wd = Number(formatInTimeZone(p.postedAt, tz, "i")) - 1;
    const b = Math.floor(Number(formatInTimeZone(p.postedAt, tz, "H")) / 3);
    cells[wd][b].list.push(p);
  }
  return cells.map((row, wd) => row.map((c, b) => ({ weekday: wd, bucket: b, count: c.list.length, rate: aggregate(c.list).engagementRate })));
}

/** 投稿が2件以上ある時間帯のうち、エンゲージメント率の高い順 */
export function bestSlots(heat: HeatCell[][], n = 3): HeatCell[] {
  return heat
    .flat()
    .filter((c) => c.count >= 2 && c.rate != null)
    .sort((a, b) => b.rate! - a.rate!)
    .slice(0, n);
}

export const slotLabel = (c: Pick<HeatCell, "weekday" | "bucket">) => `${WEEKDAYS_JA[c.weekday]} ${HOUR_BUCKETS[c.bucket]}〜${HOUR_BUCKETS[c.bucket] + 3}時`;

/** 表示用: 0.0423 → "4.2%" */
export const fmtRate = (r: number | null | undefined, digits = 1) => (r == null ? "—" : `${(r * 100).toFixed(digits)}%`);
export const fmtNum = (n: number | null | undefined) => (n == null ? "—" : Math.round(n).toLocaleString("ja-JP"));

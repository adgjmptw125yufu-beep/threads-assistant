/**
 * 指標の計算式（仕様 7.2）。ここ以外で計算しないこと。テスト: tests/unit/metrics.test.ts
 */
export interface PostCounts {
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
  shares: number;
}

/** 表示回数がこれ未満の投稿は、率の比較から外すか注意表示する */
export const MIN_VIEWS_FOR_RATES = 100;

const rate = (num: number, views: number): number | null => (views > 0 ? num / views : null);

/** エンゲージメント率 = (いいね + 返信 + 再投稿 + 引用) ÷ 表示回数 */
export function engagementRate(c: PostCounts): number | null {
  return rate(c.likes + c.replies + c.reposts + c.quotes, c.views);
}

/** 返信率 = 返信 ÷ 表示回数 */
export function replyRate(c: PostCounts): number | null {
  return rate(c.replies, c.views);
}

/** 拡散率 = (再投稿 + 引用 + シェア) ÷ 表示回数 */
export function spreadRate(c: PostCounts): number | null {
  return rate(c.reposts + c.quotes + c.shares, c.views);
}

/** フォロワー増加数 = 期間の最終日 − 初日の followers_count（日付順に並んだ配列） */
export function followerGrowth(daily: { followersCount: number | null }[]): number | null {
  const known = daily.filter((d) => d.followersCount != null);
  if (known.length < 2) return null;
  return known[known.length - 1].followersCount! - known[0].followersCount!;
}

/** 率の比較に使ってよいか */
export function hasEnoughViews(c: Pick<PostCounts, "views">): boolean {
  return c.views >= MIN_VIEWS_FOR_RATES;
}

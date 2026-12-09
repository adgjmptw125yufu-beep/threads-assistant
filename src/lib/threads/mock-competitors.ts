/**
 * モックの「公開アカウント」と投稿（キーワード検索・profile_lookup・profile_posts 用）。
 * 本物のアカウントではない架空のデータ。開発・テストで候補選びの画面を動かすために使う。
 */
import type { PublicPost, PublicProfile } from "./types";

interface MockCompetitor {
  profile: PublicProfile;
  posts: string[];
}

const DAY = 86_400_000;

const HOOKS = [
  "肩こりのストレッチ、夜だけやっていませんか？",
  "デスクワークの姿勢、実は「座り方」で9割決まります",
  "整体に通っても戻る人の共通点",
  "昼休み3分でできる首のストレッチ",
  "わたしも以前は毎日頭痛薬を飲んでいました",
  "肩こりがひどい日、ありますよね",
  "ストレッチは朝派？夜派？",
  "スマホ首を防ぐ3つの習慣",
];

const BODY = "\n\nわかります、つい後回しにしてしまいますよね。\n\n① 肩を回す ② 首を傾ける ③ 腕を伸ばす\n\n1分だけでいいので、タイマーをかけてみて。\n\nくわしい動画はプロフィールのLINEから無料でどうぞ。";

function competitor(username: string, name: string, followers: number, bio: string, offset: number): MockCompetitor {
  return {
    profile: {
      username,
      name,
      biography: bio,
      is_verified: false,
      follower_count: followers,
      likes_count: Math.round(followers * 0.4),
      replies_count: Math.round(followers * 0.05),
      reposts_count: Math.round(followers * 0.02),
      quotes_count: Math.round(followers * 0.005),
      views_count: followers * 12,
    },
    posts: Array.from({ length: 8 }, (_, i) => HOOKS[(i + offset) % HOOKS.length] + BODY),
  };
}

export const MOCK_COMPETITORS: MockCompetitor[] = [
  competitor("katakori_lab", "肩こりラボ", 18400, "肩こり専門の整体院｜昼休みストレッチ｜LINEで無料動画プレゼント", 0),
  competitor("seitai_hana", "整体師はな", 9200, "整体師歴10年｜デスクワークの姿勢改善｜公式LINEで相談受付", 1),
  competitor("desk_stretch", "デスクでストレッチ", 6400, "会社員向け1分ストレッチ｜毎日19時更新", 2),
  competitor("posture_coach", "姿勢コーチ", 12100, "理学療法士｜姿勢と肩こり｜無料診断はプロフィールから", 3),
  competitor("kubi_kata_care", "首と肩のケア", 3300, "首・肩のセルフケア｜スマホ首対策", 4),
  competitor("hiru_yasumi_yoga", "昼休みヨガ", 5100, "オフィスでできるヨガ｜オンラインレッスン", 5),
  competitor("massage_mom", "ママ整体", 2700, "子育て中の肩こりケア", 6),
  competitor("small_new_acc", "はじめたばかり", 80, "肩こりストレッチを発信します", 7),
];

/** 投稿IDは username と番号から決める（同じ検索で同じIDになるように） */
function toPost(c: MockCompetitor, i: number, anchor: number): PublicPost {
  const id = `${c.profile.username}_${i}`;
  return {
    id,
    text: c.posts[i],
    media_type: "TEXT_POST",
    permalink: `https://www.threads.com/@${c.profile.username}/post/M${Buffer.from(id).toString("hex").slice(-10)}`,
    timestamp: new Date(anchor - (i + 1) * DAY * 2).toISOString().replace(/\.\d{3}Z$/, "+0000"),
    username: c.profile.username,
    has_replies: true,
    is_quote_post: false,
    is_reply: false,
  };
}

export function mockSearch(q: string, searchType: "TOP" | "RECENT", limit: number, anchor: number): PublicPost[] {
  const words = q.split(/[\s　]+/).filter(Boolean);
  if (!words.length) return [];
  const hits: PublicPost[] = [];
  for (const c of MOCK_COMPETITORS) {
    c.posts.forEach((text, i) => {
      if (words.some((w) => text.includes(w) || (c.profile.biography ?? "").includes(w))) hits.push(toPost(c, i, anchor));
    });
  }
  // TOP はフォロワーの多い順、RECENT は新しい順
  const sorted =
    searchType === "TOP"
      ? hits.sort((a, b) => followerOf(b.username) - followerOf(a.username))
      : hits.sort((a, b) => (b.timestamp ?? "").localeCompare(a.timestamp ?? ""));
  return sorted.slice(0, limit);
}

function followerOf(username?: string) {
  return MOCK_COMPETITORS.find((c) => c.profile.username === username)?.profile.follower_count ?? 0;
}

export function mockFindCompetitor(username: string): MockCompetitor | undefined {
  return MOCK_COMPETITORS.find((c) => c.profile.username === username);
}

export function mockProfilePosts(username: string, limit: number, anchor: number): PublicPost[] {
  const c = mockFindCompetitor(username);
  return c ? c.posts.map((_, i) => toPost(c, i, anchor)).slice(0, limit) : [];
}

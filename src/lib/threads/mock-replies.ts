import type { ThreadsReply } from "./types";

/**
 * 開発・テスト用の返信（架空のアカウント）。
 * 同じ投稿には毎回同じ返信が返る（id から決まる）。
 */
const OTHERS = ["mika_office", "taro_desk", "yuki_mama", "kenji_run", "aya_nurse", "sora_dev", "hana_cafe", "ryo_sales", "emi_yoga", "nao_teacher"];

const QUESTIONS = [
  "朝と夜、どっちにやるのがいいですか？",
  "肩を回すとき、ゴリゴリ鳴るのは大丈夫ですか？",
  "1日に何回くらいやればいいですか？",
  "座ったままでもできますか？",
  "頭痛がするときもやって大丈夫ですか？",
];
const EMPATHY = [
  "わかります…夕方になると肩がガチガチです",
  "まさに今日それでした笑",
  "デスクワーク10年目、ずっとこれに悩んでます",
  "昼休みはスマホ見て終わっちゃうんですよね",
];
const THANKS = [
  "さっそくやってみました！首が軽くなりました",
  "保存しました。明日の昼にやります",
  "1分ならできそう。ありがとうございます",
  "同僚にも教えます！",
];
const MY_ANSWER = "ありがとうございます！朝は軽めに、夜はゆっくりがおすすめです。";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function mockReplies(mediaId: string, count: number, postedAt: Date, ownUsername: string): ThreadsReply[] {
  const out: ThreadsReply[] = [];
  const n = Math.min(count, 40);
  for (let i = 0; i < n; i++) {
    const seed = Math.floor(hash(mediaId) * 1000);
    const pool = [QUESTIONS, EMPATHY, THANKS][(seed + i) % 3];
    const text = pool[(seed + i * 7) % pool.length];
    const id = `${mediaId}_r${i}`;
    const at = new Date(postedAt.getTime() + (i + 1) * 17 * 60_000);
    out.push({
      id,
      text,
      username: OTHERS[(seed + i * 3) % OTHERS.length],
      permalink: `https://www.threads.com/@x/post/${id}`,
      timestamp: at.toISOString().replace(/\.\d{3}Z$/, "+0000"),
      media_type: "TEXT_POST",
      is_reply_owned_by_me: false,
      hide_status: i === 3 ? "HIDDEN" : "NOT_HUSHED",
      replied_to: { id: mediaId },
      root_post: { id: mediaId },
    });
    // 最初の質問にだけ、本人が答えている
    if (pool === QUESTIONS && !out.some((o) => o.is_reply_owned_by_me)) {
      out.push({
        id: `${id}_me`,
        text: MY_ANSWER,
        username: ownUsername,
        timestamp: new Date(at.getTime() + 30 * 60_000).toISOString().replace(/\.\d{3}Z$/, "+0000"),
        media_type: "TEXT_POST",
        is_reply_owned_by_me: true,
        hide_status: "NOT_HUSHED",
        replied_to: { id },
        root_post: { id: mediaId },
      });
    }
  }
  return out;
}

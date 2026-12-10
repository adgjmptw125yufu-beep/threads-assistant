import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runAiTask } from "@/lib/ai/client";
import { consumeAiQuota } from "@/lib/ai/usage";
import { ReplySummaryOutputSchema, type ReplySummaryOutput } from "@/lib/ai/schemas";
import { conceptToPrompt } from "@/lib/concept";
import { ThreadsApiError, threadsClient, type ThreadsReply } from "@/lib/threads";
import { getAccessToken, markNeedsReauthIfNeeded } from "@/lib/threads/tokens";

/**
 * 自分の投稿への返信の取得と分析（threads_read_replies）。
 * GET /{media-id}/conversation で、返信への返信も含めて古い順に取る。
 */
export const MAX_REPLY_PAGES = 8;
/** AIに渡す返信の上限（長くなりすぎないように） */
export const MAX_REPLIES_FOR_AI = 80;

export class ReplyError extends Error {}

/** 保存する形（アプリで使う項目だけ） */
export interface StoredReply {
  id: string;
  text: string;
  username: string | null;
  timestamp: string | null;
  mine: boolean;
  hidden: boolean;
  repliedTo: string | null;
}

export function toStored(r: ThreadsReply): StoredReply {
  return {
    id: r.id,
    text: r.text ?? "",
    username: r.username ?? null,
    timestamp: r.timestamp ?? null,
    mine: !!r.is_reply_owned_by_me,
    // 非表示・制限された返信は、一覧では薄く表示し、分析からは外す
    hidden: !!r.hide_status && !["NOT_HUSHED", "UNHUSHED"].includes(r.hide_status),
    repliedTo: r.replied_to?.id ?? null,
  };
}

const QUESTION = /[?？]|ですか|ますか|でしょうか|どう(すれば|したら)/;

export interface ReplyStats {
  /** 他の人からの返信（非表示を除く） */
  fromOthers: number;
  /** 返信してくれた人数 */
  people: number;
  /** 質問の返信 */
  questions: number;
  /** まだ自分が答えていない質問 */
  unanswered: StoredReply[];
  /** 自分の返信 */
  mine: number;
  hidden: number;
}

/** 返信の集計（AIを使わず、アプリで数える） */
export function replyStats(replies: StoredReply[]): ReplyStats {
  const others = replies.filter((r) => !r.mine && !r.hidden);
  const answered = new Set(replies.filter((r) => r.mine && r.repliedTo).map((r) => r.repliedTo));
  const questions = others.filter((r) => QUESTION.test(r.text));
  return {
    fromOthers: others.length,
    people: new Set(others.map((r) => r.username ?? r.id)).size,
    questions: questions.length,
    unanswered: questions.filter((r) => !answered.has(r.id)),
    mine: replies.filter((r) => r.mine).length,
    hidden: replies.filter((r) => r.hidden).length,
  };
}

async function ownPostOf(userId: string, postId: string) {
  const post = await prisma.ownPost.findFirst({ where: { id: postId, account: { userId } } });
  if (!post) throw new ReplyError("投稿が見つかりません");
  return post;
}

/** 返信を取り込む（何度押しても、最新の一覧で置き換えるだけ） */
export async function fetchReplies(userId: string, postId: string, now = new Date()): Promise<number> {
  const post = await ownPostOf(userId, postId);
  const client = threadsClient();
  const all: StoredReply[] = [];
  try {
    const { token } = await getAccessToken(userId);
    let after: string | undefined;
    for (let page = 0; page < MAX_REPLY_PAGES; page++) {
      const r = await client.getConversation(token, post.mediaId, { after });
      all.push(...r.replies.map(toStored));
      if (!r.after) break;
      after = r.after;
    }
  } catch (e) {
    if (e instanceof ThreadsApiError) {
      await markNeedsReauthIfNeeded(userId, e);
      if (e.kind === "token") throw new ReplyError("Threadsとの連携が切れています。設定画面から再連携してください");
      if (e.kind === "permission") throw new ReplyError("返信を読む権限（threads_read_replies）がありません。設定画面から再連携し、返信の権限を許可してください");
      if (e.kind === "rate_limit") throw new ReplyError("Threads APIの上限に達しました。時間をおいてもう一度お試しください");
      throw new ReplyError("返信を取得できませんでした。しばらくしてからもう一度お試しください");
    }
    throw e;
  }
  await prisma.ownPost.update({
    where: { id: post.id },
    // 返信が変わったら、前の要約は古くなるので消す
    data: { replies: all as unknown as Prisma.InputJsonValue, repliesFetchedAt: now, replySummary: Prisma.DbNull },
  });
  return all.length;
}

export function storedReplies(json: unknown): StoredReply[] {
  return Array.isArray(json) ? (json as StoredReply[]) : [];
}

/** 返信の内容をAIで要約する（他の人の返信の本文だけを渡し、アカウント名は渡さない） */
export async function summarizeReplies(userId: string, postId: string): Promise<ReplySummaryOutput> {
  const post = await ownPostOf(userId, postId);
  const replies = storedReplies(post.replies).filter((r) => !r.mine && !r.hidden && r.text.trim());
  if (!post.repliesFetchedAt) throw new ReplyError("先に「返信を取得」を押してください");
  if (replies.length < 3) throw new ReplyError("返信が3件以上あるときに要約できます");
  const concept = await prisma.conceptProfile.findUnique({ where: { userId } });
  const sample = replies.slice(0, MAX_REPLIES_FOR_AI);
  await consumeAiQuota(userId);
  const out = await runAiTask({
    userId,
    name: "reply-summary",
    schema: ReplySummaryOutputSchema,
    vars: {
      concept_text: concept ? conceptToPrompt(concept) : "未設定",
      post_text: post.text ?? "",
      replies: sample.map((r, i) => `${i + 1}. ${r.text.replace(/\s+/g, " ").slice(0, 200)}`).join("\n"),
      reply_count: sample.length,
    },
    validate: (o) => {
      const total = o.themes.reduce((s, t) => s + t.count, 0);
      if (total > sample.length) return `themes の count の合計（${total}）が返信の数（${sample.length}）を超えています。`;
      return null;
    },
  });
  await prisma.ownPost.update({ where: { id: post.id }, data: { replySummary: out as unknown as Prisma.InputJsonValue } });
  return out;
}

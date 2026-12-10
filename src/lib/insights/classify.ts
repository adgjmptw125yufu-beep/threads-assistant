import { prisma } from "@/lib/db";
import { runAiTask } from "@/lib/ai/client";
import { ClassifyOutputSchema } from "@/lib/ai/schemas";
import { consumeAiQuota } from "@/lib/ai/usage";
import { AiError } from "@/lib/ai/errors";
import { patternsAsMarkdownTable, type PatternKey } from "@/lib/patterns";
import { aiProvider } from "@/lib/ai/provider";
import { ruleClassify } from "@/lib/pattern-rules";

/**
 * 自分の投稿を5パターンに分類する（仕様 7.1）。
 * - 予約から作った投稿（patternSource=schedule）と、ユーザーが直した投稿（user）は分類し直さない
 * - 1回のAI呼び出しで BATCH 件まとめて分類する
 */
export const CLASSIFY_BATCH = 20;

export async function classifyUnlabeled(userId: string, opts: { limit?: number } = {}): Promise<number> {
  const account = await prisma.threadsAccount.findUnique({ where: { userId }, select: { id: true } });
  if (!account) return 0;
  const posts = await prisma.ownPost.findMany({
    where: { accountId: account.id, pattern: null, text: { not: null } },
    orderBy: { postedAt: "desc" },
    take: opts.limit ?? 100,
    select: { id: true, text: true },
  });
  const targets = posts.filter((p) => p.text && p.text.trim());
  let done = 0;
  // コピー＆貼り付けモード: 毎日のジョブで自動に分類するため、AIではなく決まりごとで分ける（あとで手で直せる）
  if (aiProvider() === "manual") {
    for (const p of targets) {
      const r = ruleClassify(p.text!);
      const res = await prisma.ownPost.updateMany({ where: { id: p.id, pattern: null }, data: { pattern: r.pattern, patternSource: "rule", patternReason: r.reason } });
      done += res.count;
    }
    return done;
  }
  for (let i = 0; i < targets.length; i += CLASSIFY_BATCH) {
    const chunk = targets.slice(i, i + CLASSIFY_BATCH);
    try {
      await consumeAiQuota(userId);
    } catch (e) {
      if (e instanceof AiError && e.kind === "limit") break;
      throw e;
    }
    const ids = new Set(chunk.map((p) => p.id));
    const out = await runAiTask({
      userId,
      name: "pattern-classify",
      schema: ClassifyOutputSchema,
      maxTokens: 8000,
      vars: {
        patterns_table: patternsAsMarkdownTable(),
        posts: chunk.map((p) => `---\nid: ${p.id}\n${p.text!.slice(0, 1500)}`).join("\n"),
        post_list: chunk.map((p) => ({ id: p.id, text: p.text })),
      },
      validate: (o) => {
        const missing = chunk.filter((p) => !o.items.some((x) => x.id === p.id));
        return missing.length ? `次の id の分類がありません: ${missing.map((m) => m.id).join(", ")}` : null;
      },
    });
    for (const item of out.items) {
      if (!ids.has(item.id)) continue;
      // ユーザーが同時に直していたら上書きしない
      const res = await prisma.ownPost.updateMany({
        where: { id: item.id, pattern: null },
        data: { pattern: item.pattern as PatternKey, patternSource: "ai", patternReason: item.reason.slice(0, 200) },
      });
      done += res.count;
    }
  }
  return done;
}

/** ユーザーが手でパターンを直す */
export async function setPostPattern(userId: string, postId: string, pattern: PatternKey | null) {
  const post = await prisma.ownPost.findFirst({ where: { id: postId, account: { userId } } });
  if (!post) throw new Error("投稿が見つかりません");
  await prisma.ownPost.update({
    where: { id: post.id },
    data: pattern ? { pattern, patternSource: "user", patternReason: null } : { pattern: null, patternSource: null, patternReason: null },
  });
}

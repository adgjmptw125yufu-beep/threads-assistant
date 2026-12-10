/**
 * 競合分析（機能A・手入力モード）のDB操作とAI呼び出し。
 * 他人の投稿の反応数は公式APIで取れないため、URL・本文・いいね数・返信数はユーザーの手入力（仕様 3.2）。
 * 非公式のスクレイピングはしない。入力されたURLを開きに行くこともしない。
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runAiTask } from "@/lib/ai/client";
import { consumeAiQuota, todayInTz } from "@/lib/ai/usage";
import { CrossComparisonOutputSchema, PostAnalysisOutputSchema, type PostAnalysisOutput } from "@/lib/ai/schemas";
import { conceptToPrompt } from "@/lib/concept";
import { firstLine } from "@/lib/checks/text";
import { formatInTimeZone } from "date-fns-tz";
import {
  checkPostUrl,
  cleanComparison,
  MAX_ACCOUNTS,
  MAX_POSTS_PER_ACCOUNT,
  missingAnalysisFields,
  normalizeUsername,
  profileUrl,
  researchProgress,
  validateComparison,
  type AnalysisLike,
  type ComparisonContent,
  type EvidencePost,
  type StructureStep,
} from "./core";

/** 画面にそのまま出してよいメッセージを持つエラー */
export class ResearchError extends Error {}

export async function loadResearch(userId: string, researchId: string) {
  const r = await prisma.competitorResearch.findFirst({
    where: { id: researchId, userId },
    include: {
      // 分析の対象は「選んだ」アカウントだけ（APIモードの候補は selected=false のまま残る）
      accounts: {
        where: { selected: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: { posts: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { analysis: true } } },
      },
      comparison: true,
    },
  });
  if (!r) throw new ResearchError("競合分析が見つかりません");
  return r;
}
export type LoadedResearch = Awaited<ReturnType<typeof loadResearch>>;
type LoadedAnalysis = NonNullable<LoadedResearch["accounts"][number]["posts"][number]["analysis"]>;

/** DBの行を、純粋関数で扱う形にする */
export function toAnalysisLike(a: LoadedAnalysis | null): (AnalysisLike & { funnelVerified: boolean }) | null {
  if (!a) return null;
  return {
    hook: a.hook,
    structure: (a.structure as unknown as StructureStep[]) ?? [],
    funnelPlacement: a.funnelPlacement,
    funnelCta: a.funnelCta,
    funnelLinkTarget: a.funnelLinkTarget,
    funnelOffer: a.funnelOffer,
    funnelVerified: a.funnelVerified,
    insightFact: a.insightFact,
    insightReason: a.insightReason,
    insightIfMe: a.insightIfMe,
    whyReadToEnd: a.whyReadToEnd,
    author: a.author,
  };
}

export function progressOf(r: LoadedResearch) {
  return researchProgress(r.accounts.map((a) => ({ username: a.username, posts: a.posts.map((p) => ({ analysis: toAnalysisLike(p.analysis) })) })));
}

export function evidencePostsOf(r: LoadedResearch): (EvidencePost & { id: string; hook: string })[] {
  return r.accounts.flatMap((a) =>
    a.posts.map((p) => ({ id: p.id, username: a.username, postUrl: p.postUrl, hook: p.analysis?.hook || firstLine(p.text) })),
  );
}

async function userTz(userId: string) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, assistMode: true } });
  return u;
}

/** "yyyy-MM-dd" を @db.Date 用の日付にする。空ならユーザーの今日 */
function dateOrToday(input: string | undefined, tz: string): Date {
  if (input && /^\d{4}-\d{2}-\d{2}$/.test(input)) return new Date(`${input}T00:00:00Z`);
  return todayInTz(tz);
}

/* ---------- 調査 ---------- */

export function parseKeywords(raw: string): string[] {
  return Array.from(new Set(raw.split(/[,、，\n]+/).map((k) => k.trim()).filter(Boolean))).slice(0, 20);
}

export async function createResearch(userId: string, input: { targetDesc: string; keywords: string[] }): Promise<string> {
  // 取得モードは連携アカウントの設定に合わせる（審査後に設定画面で api に切り替える）
  const account = await prisma.threadsAccount.findUnique({ where: { userId }, select: { fetchMode: true } });
  const r = await prisma.competitorResearch.create({
    data: { userId, targetDesc: input.targetDesc, keywords: input.keywords, mode: account?.fetchMode ?? "manual" },
  });
  return r.id;
}

export async function updateResearch(userId: string, researchId: string, input: { targetDesc: string; keywords: string[] }) {
  await loadResearch(userId, researchId);
  await prisma.competitorResearch.update({ where: { id: researchId }, data: input });
}

export async function deleteResearch(userId: string, researchId: string) {
  const res = await prisma.competitorResearch.deleteMany({ where: { id: researchId, userId } });
  if (!res.count) throw new ResearchError("競合分析が見つかりません");
}

/* ---------- アカウント ---------- */

export interface AccountInput {
  username: string;
  followerCount?: number;
  followerCountCheckedOn?: string;
  biography?: string;
  pinnedPostUrl?: string;
}

function checkPinned(url: string | undefined, username: string): string | null {
  if (!url) return null;
  const c = checkPostUrl(url, username);
  if (!c.ok) throw new ResearchError(`固定投稿のURL: ${c.error}`);
  return c.url;
}

export async function addAccount(userId: string, researchId: string, input: AccountInput): Promise<string> {
  const r = await loadResearch(userId, researchId);
  const username = normalizeUsername(input.username);
  if (!username) throw new ResearchError("アカウント名は英数字・ピリオド・アンダーバーで入力してください（例: @seitai_tanaka）");
  if (r.accounts.length >= MAX_ACCOUNTS) throw new ResearchError(`1回の競合分析で追加できるのは${MAX_ACCOUNTS}アカウントまでです`);
  if (r.accounts.some((a) => a.username === username)) throw new ResearchError(`@${username} はすでに追加されています`);
  const { timezone } = await userTz(userId);
  // APIモードの候補にいるアカウントなら、それを選んだことにする（入力した値で上書き）
  const candidate = await prisma.competitorAccount.findUnique({ where: { researchId_username: { researchId, username } } });
  if (candidate) {
    await prisma.competitorAccount.update({
      where: { id: candidate.id },
      data: {
        selected: true,
        ...(input.followerCount != null ? { followerCount: input.followerCount, followerCountCheckedOn: dateOrToday(input.followerCountCheckedOn, timezone) } : {}),
        ...(input.biography ? { biography: input.biography } : {}),
        ...(input.pinnedPostUrl ? { pinnedPostUrl: checkPinned(input.pinnedPostUrl, username) } : {}),
      },
    });
    return candidate.id;
  }
  const acc = await prisma.competitorAccount.create({
    data: {
      researchId,
      username,
      profileUrl: profileUrl(username),
      followerCount: input.followerCount ?? null,
      followerCountCheckedOn: input.followerCount != null ? dateOrToday(input.followerCountCheckedOn, timezone) : null,
      biography: input.biography || null,
      pinnedPostUrl: checkPinned(input.pinnedPostUrl, username),
      selected: true,
      source: "manual",
    },
  });
  return acc.id;
}

async function ownedAccount(userId: string, accountId: string) {
  const acc = await prisma.competitorAccount.findFirst({ where: { id: accountId, research: { userId } }, include: { posts: true } });
  if (!acc) throw new ResearchError("アカウントが見つかりません");
  return acc;
}

export async function updateAccount(userId: string, accountId: string, input: Omit<AccountInput, "username">) {
  const acc = await ownedAccount(userId, accountId);
  const { timezone } = await userTz(userId);
  const countChanged = input.followerCount !== (acc.followerCount ?? undefined);
  await prisma.competitorAccount.update({
    where: { id: acc.id },
    data: {
      followerCount: input.followerCount ?? null,
      followerCountCheckedOn:
        input.followerCount == null ? null : input.followerCountCheckedOn || countChanged ? dateOrToday(input.followerCountCheckedOn, timezone) : acc.followerCountCheckedOn,
      biography: input.biography || null,
      pinnedPostUrl: checkPinned(input.pinnedPostUrl, acc.username),
    },
  });
  return acc.researchId;
}

export async function deleteAccount(userId: string, accountId: string) {
  const acc = await ownedAccount(userId, accountId);
  if (acc.source === "api") {
    // APIモードの候補は消さずに「選ばない」に戻す（もう一度選び直せるように）。参考投稿と分析は消す
    await prisma.$transaction([
      prisma.competitorPost.deleteMany({ where: { accountId: acc.id } }),
      prisma.competitorAccount.update({ where: { id: acc.id }, data: { selected: false } }),
    ]);
    return acc.researchId;
  }
  await prisma.competitorAccount.delete({ where: { id: acc.id } });
  return acc.researchId;
}

/* ---------- 参考投稿 ---------- */

export interface PostInput {
  postUrl: string;
  text: string;
  postedOn?: string;
  likes: number;
  replies: number;
  countsCheckedOn?: string;
}

export async function addPost(userId: string, accountId: string, input: PostInput): Promise<string> {
  const acc = await ownedAccount(userId, accountId);
  const url = checkPostUrl(input.postUrl, acc.username);
  if (!url.ok) throw new ResearchError(url.error);
  if (acc.posts.length >= MAX_POSTS_PER_ACCOUNT) throw new ResearchError(`1アカウントの参考投稿は${MAX_POSTS_PER_ACCOUNT}件までです`);
  if (acc.posts.some((p) => p.postUrl === url.url)) throw new ResearchError("この投稿はすでに追加されています");
  const { timezone } = await userTz(userId);
  const post = await prisma.competitorPost.create({
    data: {
      accountId: acc.id,
      postUrl: url.url,
      text: input.text.trim(),
      postedAt: input.postedOn ? dateOrToday(input.postedOn, timezone) : null,
      likes: input.likes,
      replies: input.replies,
      countsCheckedOn: dateOrToday(input.countsCheckedOn, timezone),
      source: "manual",
      isReference: true,
    },
  });
  return post.id;
}

async function ownedPost(userId: string, postId: string) {
  const post = await prisma.competitorPost.findFirst({
    where: { id: postId, account: { research: { userId } } },
    include: { account: { include: { posts: { select: { id: true, postUrl: true } } } }, analysis: true },
  });
  if (!post) throw new ResearchError("投稿が見つかりません");
  return post;
}

export async function updatePost(userId: string, postId: string, input: PostInput) {
  const post = await ownedPost(userId, postId);
  const url = checkPostUrl(input.postUrl, post.account.username);
  if (!url.ok) throw new ResearchError(url.error);
  if (post.account.posts.some((p) => p.id !== post.id && p.postUrl === url.url)) throw new ResearchError("この投稿はすでに追加されています");
  const { timezone } = await userTz(userId);
  const countsChanged = input.likes !== post.likes || input.replies !== post.replies;
  await prisma.competitorPost.update({
    where: { id: post.id },
    data: {
      postUrl: url.url,
      text: input.text.trim(),
      postedAt: input.postedOn ? dateOrToday(input.postedOn, timezone) : null,
      likes: input.likes,
      replies: input.replies,
      countsCheckedOn: input.countsCheckedOn || countsChanged ? dateOrToday(input.countsCheckedOn, timezone) : post.countsCheckedOn,
    },
  });
  return post.account.researchId;
}

export async function deletePost(userId: string, postId: string) {
  const post = await ownedPost(userId, postId);
  await prisma.competitorPost.delete({ where: { id: post.id } });
  return post.account.researchId;
}

/* ---------- 投稿ごとの分析（8.1） ---------- */

async function requireConcept(userId: string) {
  const concept = await prisma.conceptProfile.findUnique({ where: { userId } });
  if (!concept) throw new ResearchError("先に発信コンセプトを設定してください（AIが「自分なら」を書くときに使います）");
  return concept;
}

function accountForPrompt(acc: { username: string; followerCount: number | null; followerCountCheckedOn: Date | null; biography: string | null; pinnedPostUrl: string | null }) {
  return [
    `@${acc.username}`,
    `フォロワー数: ${acc.followerCount != null ? `${acc.followerCount}人${acc.followerCountCheckedOn ? `（${formatInTimeZone(acc.followerCountCheckedOn, "UTC", "yyyy/MM/dd")}時点）` : ""}` : "不明"}`,
    `プロフィール文: ${acc.biography || "不明"}`,
    `固定投稿: ${acc.pinnedPostUrl || "不明"}`,
  ].join("\n");
}

async function runPostAnalysis(userId: string, post: Awaited<ReturnType<typeof ownedPost>>): Promise<PostAnalysisOutput> {
  const concept = await requireConcept(userId);
  await consumeAiQuota(userId);
  return runAiTask({
    userId,
    name: "post-analysis",
    vars: {
      concept_profile: conceptToPrompt(concept),
      likes: post.likes ?? "不明",
      replies: post.replies ?? "不明",
      account: accountForPrompt(post.account),
      post: post.text,
    },
    schema: PostAnalysisOutputSchema,
    validate: (o) => (o.structure.length ? null : "structure が空です。本文を段に分けてください"),
    maxTokens: 6000,
  });
}

function normalizeSteps(steps: { role: string; device: string; text_excerpt?: string }[]): StructureStep[] {
  return steps
    .filter((s) => s.role.trim())
    .slice(0, 12)
    .map((s, i) => ({ step: i + 1, role: s.role.trim(), device: s.device.trim(), text_excerpt: (s.text_excerpt ?? "").trim() }));
}

/**
 * 時短モード: AIの下書きを作る。本人が直して保存したもの（author=user）は上書きしない。
 * 「なぜ最後まで読んだか」はAIに書かせない（仕様 5.3）。
 */
export async function draftAnalysis(userId: string, postId: string): Promise<void> {
  const { assistMode } = await userTz(userId);
  if (assistMode === "learning") throw new ResearchError("学習モードでは、AIの下書きは出しません。自分で書き終えてから「AIの見立てと比べる」を使ってください");
  const post = await ownedPost(userId, postId);
  if (post.analysis?.author === "user") throw new ResearchError("この投稿は、すでに自分で直した分析があります");
  const out = await runPostAnalysis(userId, post);
  const data = {
    hook: out.hook.trim() || firstLine(post.text),
    structure: normalizeSteps(out.structure) as unknown as Prisma.InputJsonValue,
    funnelPlacement: out.funnel.placement,
    funnelCta: out.funnel.cta,
    funnelLinkTarget: out.funnel.link_target,
    funnelOffer: out.funnel.offer,
    insightFact: out.insight_draft.fact,
    insightReason: out.insight_draft.reason,
    insightIfMe: out.insight_draft.if_me,
    pattern: out.pattern,
    author: "ai" as const,
    aiSnapshot: out as unknown as Prisma.InputJsonValue,
  };
  await prisma.postAnalysis.upsert({ where: { postId: post.id }, create: { postId: post.id, ...data }, update: data });
}

/** まだ分析がない投稿に、まとめてAIの下書きを作る（時短モード）。作った件数を返す */
export async function draftAllAnalyses(userId: string, researchId: string): Promise<number> {
  const r = await loadResearch(userId, researchId);
  const targets = r.accounts.flatMap((a) => a.posts).filter((p) => !p.analysis);
  let n = 0;
  for (const p of targets) {
    await draftAnalysis(userId, p.id);
    n++;
  }
  return n;
}

export interface AnalysisInput {
  hook: string;
  structure: { role: string; device: string; text_excerpt?: string }[];
  funnelPlacement: string;
  funnelCta: string;
  funnelLinkTarget: string;
  funnelOffer: string;
  funnelVerified: boolean;
  insightFact: string;
  insightReason: string;
  insightIfMe: string;
  whyReadToEnd: string;
  pattern: string | null;
}

/** 本人の記入として保存する（途中保存も可。完成かどうかは missingAnalysisFields で判定） */
export async function saveAnalysis(userId: string, postId: string, input: AnalysisInput): Promise<{ researchId: string; missing: string[] }> {
  const post = await ownedPost(userId, postId);
  const data = {
    hook: input.hook.trim(),
    structure: normalizeSteps(input.structure) as unknown as Prisma.InputJsonValue,
    funnelPlacement: input.funnelPlacement.trim(),
    funnelCta: input.funnelCta.trim(),
    funnelLinkTarget: input.funnelLinkTarget.trim(),
    funnelOffer: input.funnelOffer.trim(),
    funnelVerified: input.funnelVerified,
    insightFact: input.insightFact.trim(),
    insightReason: input.insightReason.trim(),
    insightIfMe: input.insightIfMe.trim(),
    whyReadToEnd: input.whyReadToEnd.trim() || null,
    pattern: (["hook", "empathy", "question", "howto", "story"].includes(input.pattern ?? "") ? input.pattern : null) as LoadedAnalysis["pattern"],
    author: "user" as const,
  };
  const saved = await prisma.postAnalysis.upsert({ where: { postId: post.id }, create: { postId: post.id, ...data }, update: data });
  return { researchId: post.account.researchId, missing: missingAnalysisFields(toAnalysisLike(saved)) };
}

/** 学習モード: 自分で書き終えたあとに、AIの見立てを作って並べる */
export async function compareAnalysisWithAi(userId: string, postId: string): Promise<void> {
  const post = await ownedPost(userId, postId);
  const missing = missingAnalysisFields(toAnalysisLike(post.analysis));
  if (missing.length) throw new ResearchError(`先に自分の分析を書き終えてください（足りない項目: ${missing.join("、")}）`);
  const out = await runPostAnalysis(userId, post);
  await prisma.postAnalysis.update({ where: { postId: post.id }, data: { aiSnapshot: out as unknown as Prisma.InputJsonValue } });
}

/* ---------- 横断比較（8.2） ---------- */

function analysesJson(r: LoadedResearch): string {
  const rows = r.accounts.flatMap((a) =>
    a.posts.map((p) => {
      const an = p.analysis;
      return {
        account: `@${a.username}`,
        account_url: a.profileUrl,
        followers: a.followerCount,
        post_url: p.postUrl,
        likes: p.likes,
        replies: p.replies,
        hook: an?.hook ?? firstLine(p.text),
        structure: (an?.structure as unknown as StructureStep[] | undefined)?.map((s) => ({ role: s.role, device: s.device })) ?? [],
        funnel: an ? { placement: an.funnelPlacement, cta: an.funnelCta, link_target: an.funnelLinkTarget, offer: an.funnelOffer, verified: an.funnelVerified } : null,
        insight: an ? { fact: an.insightFact, reason: an.insightReason, if_me: an.insightIfMe } : null,
        why_read_to_end: an?.whyReadToEnd ?? null,
        pattern: an?.pattern ?? null,
        bio: a.biography,
      };
    }),
  );
  return JSON.stringify(rows, null, 2);
}

async function runComparison(userId: string, r: LoadedResearch): Promise<ComparisonContent> {
  const concept = await requireConcept(userId);
  const posts = evidencePostsOf(r);
  await consumeAiQuota(userId);
  const out = await runAiTask({
    userId,
    name: "cross-comparison",
    vars: { concept_profile: conceptToPrompt(concept), analyses_json: analysesJson(r) },
    schema: CrossComparisonOutputSchema,
    // 根拠のない主張は受け取らない（受け入れ基準: 4項目それぞれに根拠のアカウント・投稿）
    validate: (o) => validateComparison(cleanComparison(o, posts), posts),
    maxTokens: 8000,
  });
  return cleanComparison(out, posts);
}

function requireCanCompare(r: LoadedResearch) {
  const p = progressOf(r);
  if (!p.canCompare) throw new ResearchError(`まだ横断比較に進めません。\n${p.blockers.join("\n")}`);
}

/** 時短モード: AIが横断比較の下書きを作る。確定済みのものや、本人が書いたものは上書きしない */
export async function draftComparison(userId: string, researchId: string): Promise<void> {
  const { assistMode } = await userTz(userId);
  if (assistMode === "learning") throw new ResearchError("学習モードでは、AIの下書きは出しません。自分で書いて保存してから「AIの見立てと比べる」を使ってください");
  const r = await loadResearch(userId, researchId);
  requireCanCompare(r);
  if (r.comparison?.author === "user") throw new ResearchError("すでに自分で書いた横断比較があります");
  const c = await runComparison(userId, r);
  const data = {
    common: c.common as unknown as Prisma.InputJsonValue,
    differences: c.differences as unknown as Prisma.InputJsonValue,
    borrow: c.borrow as unknown as Prisma.InputJsonValue,
    gaps: c.gaps as unknown as Prisma.InputJsonValue,
    author: "ai" as const,
    aiSnapshot: c as unknown as Prisma.InputJsonValue,
    finalizedAt: null,
  };
  await prisma.crossComparison.upsert({ where: { researchId }, create: { researchId, ...data }, update: data });
}

/** 本人が直した横断比較を保存する。finalize なら4項目の根拠を確かめてから確定する */
export async function saveComparison(userId: string, researchId: string, content: ComparisonContent, opts: { finalize: boolean }): Promise<void> {
  const r = await loadResearch(userId, researchId);
  requireCanCompare(r);
  const posts = evidencePostsOf(r);
  const c = cleanComparison(content, posts);
  if (opts.finalize) {
    const problem = validateComparison(c, posts);
    if (problem) throw new ResearchError(`確定できません。\n${problem}`);
  }
  const data = {
    common: c.common as unknown as Prisma.InputJsonValue,
    differences: c.differences as unknown as Prisma.InputJsonValue,
    borrow: c.borrow as unknown as Prisma.InputJsonValue,
    gaps: c.gaps as unknown as Prisma.InputJsonValue,
    author: "user" as const,
    finalizedAt: opts.finalize ? new Date() : null,
  };
  await prisma.crossComparison.upsert({ where: { researchId }, create: { researchId, ...data }, update: data });
}

/** 学習モード: 自分で書いた横断比較と、AIの見立てを並べる */
export async function compareComparisonWithAi(userId: string, researchId: string): Promise<void> {
  const r = await loadResearch(userId, researchId);
  requireCanCompare(r);
  if (!r.comparison || r.comparison.author !== "user") throw new ResearchError("先に自分で横断比較を書いて保存してください");
  const c = await runComparison(userId, r);
  await prisma.crossComparison.update({ where: { researchId }, data: { aiSnapshot: c as unknown as Prisma.InputJsonValue } });
}

export function comparisonOf(r: LoadedResearch): ComparisonContent | null {
  const c = r.comparison;
  if (!c) return null;
  return {
    common: (c.common as unknown as ComparisonContent["common"]) ?? [],
    differences: (c.differences as unknown as ComparisonContent["differences"]) ?? [],
    borrow: (c.borrow as unknown as ComparisonContent["borrow"]) ?? { pattern: "", reason: "", evidence: [] },
    gaps: (c.gaps as unknown as ComparisonContent["gaps"]) ?? [],
  };
}


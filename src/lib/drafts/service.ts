import { randomUUID } from "node:crypto";
import type { ConceptProfile, PostDraft, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runAiTask } from "@/lib/ai/client";
import { consumeAiQuota } from "@/lib/ai/usage";
import { AiError } from "@/lib/ai/errors";
import { DraftsOutputSchema, RewriteOutputSchema, type AiDraft } from "@/lib/ai/schemas";
import { conceptToPrompt } from "@/lib/concept";
import { getPattern, PATTERN_KEYS, patternsAsMarkdownTable, type PatternKey } from "@/lib/patterns";
import { isOfferDraft, runChecks, type CheckContext, type CheckResult } from "@/lib/checks";
import { firstLine, normalizeParts } from "@/lib/checks/text";

export interface DraftInput {
  theme: string;
  concern: string;
  message: string;
  experience?: string;
  offer?: string;
  /** 改善レポートから引き継いだ「今回とくに試す改善案」 */
  focus?: string;
}

export interface HandoffContext {
  borrow: string | null;
  gaps: string[];
  improvements: string[];
  researchId: string | null;
  reportId: string | null;
}

/** 機能A・Cからの引き継ぎ（最新の横断比較と改善レポート） */
export async function getHandoffContext(userId: string, opts: { reportId?: string; researchId?: string } = {}): Promise<HandoffContext> {
  const comparison = await prisma.crossComparison.findFirst({
    // 本人が確定した横断比較だけを引き継ぐ（AIの下書きのままのものは使わない）
    where: { research: { userId, ...(opts.researchId ? { id: opts.researchId } : {}) }, finalizedAt: { not: null } },
    orderBy: [{ finalizedAt: "desc" }],
  });
  const report = await prisma.improvementReport.findFirst({
    where: { userId, ...(opts.reportId ? { id: opts.reportId } : {}) },
    orderBy: { createdAt: "desc" },
  });

  const borrowJson = comparison?.borrow as { pattern?: string; reason?: string } | null | undefined;
  const gapsJson = (comparison?.gaps as { point?: string }[] | null | undefined) ?? [];
  const content = report?.content as { improvements?: { what?: string; how?: string }[] } | null | undefined;

  return {
    borrow: borrowJson?.pattern ? `${borrowJson.pattern}${borrowJson.reason ? `（理由: ${borrowJson.reason}）` : ""}` : null,
    gaps: gapsJson.map((g) => g.point ?? "").filter(Boolean),
    improvements: (content?.improvements ?? []).map((i) => [i.what, i.how].filter(Boolean).join(" → ")).filter(Boolean),
    researchId: comparison?.researchId ?? null,
    reportId: report?.id ?? null,
  };
}

/** 直近30件の自分の投稿のフック（言い回しの重複を避けるため） */
export async function getRecentHooks(userId: string, limit = 30): Promise<string[]> {
  const account = await prisma.threadsAccount.findUnique({ where: { userId }, select: { id: true } });
  const posts = account
    ? await prisma.ownPost.findMany({ where: { accountId: account.id }, orderBy: { postedAt: "desc" }, take: limit, select: { text: true } })
    : [];
  return posts.map((p) => firstLine(p.text ?? "")).filter(Boolean);
}

export async function getCheckContext(userId: string): Promise<CheckContext> {
  const concept = await prisma.conceptProfile.findUnique({ where: { userId }, select: { ngWords: true } });
  return { ngWords: concept?.ngWords ?? [], recentHooks: await getRecentHooks(userId) };
}

function conceptVars(concept: ConceptProfile) {
  return {
    target: concept.target,
    who: `${concept.what}を発信する人（強み・実績: ${concept.strengths}）`,
    tone: concept.tone,
    ng_words: concept.ngWords.length ? concept.ngWords.join("、") : "なし",
  };
}

/** AIの出力をアプリの形にそろえる: 本文は1行目から始め、500文字を超える分は続きに回す */
export function normalizeAiDraft(d: AiDraft): AiDraft {
  let body = d.body.trim();
  const hook = d.hook.trim();
  if (hook && firstLine(body) !== hook && !body.startsWith(hook)) body = `${hook}\n\n${body}`;
  const parts = normalizeParts(body, d.continuation.map((c) => c.trim()).filter(Boolean));
  // CTAの種類・強さはパターンの定義に合わせる（AIが外したら直す）
  const p = getPattern(d.pattern);
  return {
    ...d,
    hook: firstLine(parts.body),
    body: parts.body,
    continuation: parts.continuation,
    cta: { type: p.cta.type as AiDraft["cta"]["type"], strength: p.cta.strength as AiDraft["cta"]["strength"], text: d.cta.text.trim() },
  };
}

function draftData(d: AiDraft, checks: CheckResult[]) {
  return {
    pattern: d.pattern,
    hook: d.hook,
    body: d.body,
    continuation: d.continuation,
    ctaType: d.cta.type,
    ctaStrength: d.cta.strength,
    ctaText: d.cta.text,
    emphasisNote: d.emphasis_note,
    aim: d.aim.trim() || null,
    checks: checks as unknown as Prisma.InputJsonValue,
  };
}

function checkDraft(d: AiDraft, ctx: CheckContext): CheckResult[] {
  return runChecks(
    { pattern: d.pattern, body: d.body, continuation: d.continuation, ctaType: d.cta.type, ctaStrength: d.cta.strength, ctaText: d.cta.text },
    ctx,
  );
}

async function requireConcept(userId: string): Promise<ConceptProfile> {
  const concept = await prisma.conceptProfile.findUnique({ where: { userId } });
  if (!concept) throw new AiError("config", "concept profile is required");
  return concept;
}

async function callDrafts(userId: string, input: DraftInput, targets: PatternKey[], handoff: HandoffContext) {
  const concept = await requireConcept(userId);
  const recentHooks = await getRecentHooks(userId);
  await consumeAiQuota(userId);
  const out = await runAiTask({
    userId,
    name: "post-drafts",
    schema: DraftsOutputSchema,
    vars: {
      concept: conceptVars(concept),
      concept_text: conceptToPrompt(concept),
      theme: input.theme,
      concern: input.concern,
      message: input.message,
      experience: input.experience,
      offer: input.offer || concept.offer,
      focus: input.focus,
      target_keys: targets,
      target_patterns: targets.map((k) => `${getPattern(k).label}（${k}）`).join("、"),
      patterns_table: patternsAsMarkdownTable(),
      borrow: handoff.borrow ?? "まだ競合分析がありません",
      gaps: handoff.gaps.length ? handoff.gaps : ["まだ競合分析がありません"],
      recent_hooks: recentHooks.length ? recentHooks.map((h) => `- ${h}`) : ["まだ投稿がありません"],
      latest_improvements: handoff.improvements.length ? handoff.improvements.map((i) => `- ${i}`) : ["まだ改善レポートがありません"],
    },
    validate: (o) => {
      const got = o.drafts.map((d) => d.pattern);
      const missing = targets.filter((t) => !got.includes(t));
      if (missing.length) return `次のパターンの案がありません: ${missing.join(", ")}。指定したパターンを1件ずつ作ってください。`;
      const empty = o.drafts.find((d) => !d.body.trim());
      if (empty) return `${empty.pattern} の本文が空です。`;
      return null;
    },
  });
  // 指定パターンごとに1件
  return targets.map((t) => normalizeAiDraft(out.drafts.find((d) => d.pattern === t)!));
}

/** 1つのテーマから5パターンの投稿案を作り、保存して batchId を返す */
export async function generateDraftBatch(
  userId: string,
  input: DraftInput,
  opts: { reportId?: string; researchId?: string } = {},
): Promise<string> {
  const handoff = await getHandoffContext(userId, opts);
  const drafts = await callDrafts(userId, input, PATTERN_KEYS, handoff);
  const ctx = await getCheckContext(userId);
  const batchId = randomUUID();
  await prisma.$transaction(
    drafts.map((d) =>
      prisma.postDraft.create({
        data: {
          userId,
          batchId,
          theme: input.theme,
          input: input as unknown as Prisma.InputJsonValue,
          sourceReportId: opts.reportId ?? null,
          sourceResearchId: handoff.researchId,
          ...draftData(d, checkDraft(d, ctx)),
        },
      }),
    ),
  );
  return batchId;
}

/** 1つのパターンだけ作り直す（同じテーマ・同じ batch のまま上書き） */
export async function regenerateDraft(userId: string, draftId: string, inputIn?: DraftInput): Promise<PostDraft> {
  const draft = await prisma.postDraft.findFirstOrThrow({ where: { id: draftId, userId } });
  assertEditable(draft);
  if (draft.planDay != null) throw new Error("1週間分のプランの投稿は、編集画面の「AIに再指示」で直してください");
  if (draft.status === "scheduled") throw new Error("予約中の投稿案は作り直せません。先に予約を取り消してください");
  const saved = (draft.input ?? {}) as Partial<DraftInput>;
  const input: DraftInput = inputIn ?? { theme: draft.theme, concern: saved.concern ?? "", message: saved.message ?? "", experience: saved.experience, offer: saved.offer, focus: saved.focus };
  const handoff = await getHandoffContext(userId, { researchId: draft.sourceResearchId ?? undefined, reportId: draft.sourceReportId ?? undefined });
  const [d] = await callDrafts(userId, input, [draft.pattern], handoff);
  const ctx = await getCheckContext(userId);
  return prisma.postDraft.update({ where: { id: draft.id }, data: { ...draftData(d, checkDraft(d, ctx)), status: "draft" } });
}

/** 「もっと短く」「共感を強く」などの再指示 */
export async function rewriteDraft(
  userId: string,
  current: { pattern: PatternKey; body: string; continuation: string[]; ctaText: string; emphasisNote?: string | null; aim?: string | null; ctaType?: string },
  instruction: string,
): Promise<{ draft: AiDraft; changeNote: string; checks: CheckResult[] }> {
  const concept = await requireConcept(userId);
  const p = getPattern(current.pattern);
  await consumeAiQuota(userId);
  const out = await runAiTask({
    userId,
    name: "post-rewrite",
    schema: RewriteOutputSchema,
    vars: {
      concept: conceptVars(concept),
      pattern_label: p.label,
      pattern_thick: p.thick.join("・"),
      pattern_thin: p.thin.length ? p.thin.join("・") : "なし",
      pattern_cta: isOfferDraft({ ctaType: current.ctaType ?? "" })
        ? "強（案件への直接誘導。最後に、どこから・どう申し込むかをはっきり書く）"
        : p.cta.label,
      draft: {
        pattern: current.pattern,
        hook: firstLine(current.body),
        body: current.body,
        continuation: current.continuation,
        cta: { type: p.cta.type, strength: p.cta.strength, text: current.ctaText },
        emphasis_note: current.emphasisNote ?? "",
        aim: current.aim ?? "",
      },
      instruction,
    },
    validate: (o) => (o.draft.pattern !== current.pattern ? "パターンを変えないでください。" : !o.draft.body.trim() ? "本文が空です。" : null),
  });
  const d = normalizeAiDraft(out.draft);
  const ctx = await getCheckContext(userId);
  const checks = isOfferDraft({ ctaType: current.ctaType ?? "" })
    ? runChecks({ pattern: d.pattern, body: d.body, continuation: d.continuation, ctaType: "offer", ctaStrength: "強", ctaText: d.cta.text }, ctx)
    : checkDraft(d, ctx);
  return { draft: d, changeNote: out.change_note, checks };
}

export function assertEditable(draft: Pick<PostDraft, "status">) {
  if (draft.status === "published") throw new Error("公開済みの投稿案は編集できません");
}

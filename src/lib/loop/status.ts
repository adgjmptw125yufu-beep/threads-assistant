import { prisma } from "@/lib/db";

/**
 * 第1章のループ（A 競合分析 → B 投稿案・予約 → C 自分の投稿の分析 → 改善案を次の B へ）が、いまどこまで進んだか。
 * 「一周した」= 横断比較を確定 → それを使った投稿を公開 → その後に改善レポート → そのレポートから次の投稿案を作った。
 */
export interface LoopFacts {
  comparisonFinalizedAt: Date | null;
  borrow: string | null;
  /** 競合分析の借りる型を渡して作り、公開した投稿 */
  publishedFromResearch: { publishedAt: Date }[];
  reports: { id: string; createdAt: Date }[];
  /** 改善レポートから作った投稿案（sourceReportId 付き） */
  draftsFromReport: { reportId: string; createdAt: Date }[];
}

export type LoopStepKey = "research" | "publish" | "report" | "next";
export interface LoopStep {
  key: LoopStepKey;
  done: boolean;
}

export function loopSteps(f: LoopFacts): { steps: LoopStep[]; completed: boolean; next: LoopStepKey | null } {
  const research = !!f.comparisonFinalizedAt;
  const firstPublish = f.publishedFromResearch.map((p) => p.publishedAt.getTime()).sort((a, b) => a - b)[0];
  const publish = research && firstPublish != null;
  // 公開した後に作ったレポートだけ数える（その投稿の結果が入っているレポート）
  const reportsAfter = publish ? f.reports.filter((r) => r.createdAt.getTime() > firstPublish!) : [];
  const report = reportsAfter.length > 0;
  const ids = new Set(reportsAfter.map((r) => r.id));
  const next = report && f.draftsFromReport.some((d) => ids.has(d.reportId));
  const steps: LoopStep[] = [
    { key: "research", done: research },
    { key: "publish", done: publish },
    { key: "report", done: report },
    { key: "next", done: next },
  ];
  return { steps, completed: next, next: steps.find((s) => !s.done)?.key ?? null };
}

export async function loadLoopFacts(userId: string): Promise<LoopFacts> {
  const [comparison, published, reports, drafts] = await Promise.all([
    prisma.crossComparison.findFirst({
      where: { research: { userId }, finalizedAt: { not: null } },
      orderBy: { finalizedAt: "desc" },
      select: { finalizedAt: true, borrow: true },
    }),
    prisma.scheduledPost.findMany({
      where: { userId, status: "published", draft: { sourceResearchId: { not: null } } },
      select: { publishedAt: true },
    }),
    prisma.improvementReport.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, createdAt: true } }),
    prisma.postDraft.findMany({ where: { userId, sourceReportId: { not: null } }, select: { sourceReportId: true, createdAt: true } }),
  ]);
  const borrow = (comparison?.borrow as { pattern?: string } | null)?.pattern ?? null;
  return {
    comparisonFinalizedAt: comparison?.finalizedAt ?? null,
    borrow,
    publishedFromResearch: published.filter((p) => p.publishedAt).map((p) => ({ publishedAt: p.publishedAt! })),
    reports,
    draftsFromReport: drafts.map((d) => ({ reportId: d.sourceReportId!, createdAt: d.createdAt })),
  };
}

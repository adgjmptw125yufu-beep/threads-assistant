import Link from "next/link";
import { Download, FileSpreadsheet } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { missingAnalysisFields, type AnalysisLike, type ResearchProgress } from "@/lib/research/core";

type StepKey = "accounts" | "analysis" | "compare";

/** 調査の進み具合（1 アカウントと参考投稿 → 2 投稿ごとの分析 → 3 横断比較・書き出し） */
export function ResearchSteps({ id, current, progress, finalized }: { id: string; current: StepKey; progress: ResearchProgress; finalized: boolean }) {
  const steps: { key: StepKey; label: string; sub: string; href: string | null }[] = [
    { key: "accounts", label: "アカウントと参考投稿", sub: `${progress.accountsWithPosts}/5アカウント`, href: `/research/${id}` },
    { key: "analysis", label: "投稿ごとの分析", sub: `${progress.analyzed}/${progress.posts}件 完成`, href: progress.posts ? `/research/${id}/analysis` : null },
    { key: "compare", label: "横断比較・書き出し", sub: finalized ? "確定済み" : progress.canCompare ? "進めます" : "まだ進めません", href: `/research/${id}/compare` },
  ];
  return (
    <nav aria-label="競合分析の手順">
      <ol className="grid grid-cols-3 gap-2">
        {steps.map((s, i) => {
          const active = s.key === current;
          const inner = (
            <>
              <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", active ? "bg-coral text-white" : "bg-muted text-muted-foreground")}>{i + 1}</span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold sm:text-sm">{s.label}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{s.sub}</span>
              </span>
            </>
          );
          const cls = cn("flex items-center gap-2 rounded-xl border px-2 py-2 sm:px-3", active ? "border-coral/50 bg-coral-soft" : "border-border bg-white");
          return (
            <li key={s.key}>
              {s.href && !active ? (
                <Link href={s.href} className={cn(cls, "hover:bg-muted/50")} data-testid={`step-${s.key}`}>
                  {inner}
                </Link>
              ) : (
                <span className={cls} aria-current={active ? "step" : undefined} data-testid={`step-${s.key}`}>
                  {inner}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function Flash({ msg, error }: { msg?: string; error?: string }) {
  if (error) {
    return (
      <p className="whitespace-pre-line rounded-xl border border-danger/30 bg-red-50 px-4 py-3 text-sm text-danger" role="alert" data-testid="flash-error">
        {error}
      </p>
    );
  }
  if (msg) {
    return (
      <p className="rounded-xl border border-success/30 bg-green-50 px-4 py-3 text-sm text-success" role="status" data-testid="flash-msg">
        {msg}
      </p>
    );
  }
  return null;
}

export function ExportButtons({ id }: { id: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline" size="sm">
        <a href={`/api/export/research/${id}/csv`} download data-testid="export-csv">
          <Download className="h-4 w-4" />
          CSVで書き出す
        </a>
      </Button>
      <Button asChild variant="outline" size="sm">
        <a href={`/api/export/research/${id}/xlsx`} download data-testid="export-xlsx">
          <FileSpreadsheet className="h-4 w-4" />
          xlsx（Googleスプレッドシート用）
        </a>
      </Button>
    </div>
  );
}

export function AnalysisStatus({ analysis }: { analysis: AnalysisLike | null }) {
  if (!analysis) return <Badge variant="muted">未分析</Badge>;
  const missing = missingAnalysisFields(analysis);
  if (!missing.length) return <Badge variant="success">完成</Badge>;
  if (analysis.author === "ai") return <Badge variant="sky">AIの下書き</Badge>;
  return <Badge variant="warning">書きかけ</Badge>;
}

/** 参考シートの記入例（仕様 5.3）。画面のヘルプとして出す */
export function SheetExample() {
  return (
    <details className="rounded-xl border border-border bg-white px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">記入例を見る</summary>
      <dl className="mt-2 grid gap-x-3 gap-y-1 sm:grid-cols-[7rem_1fr]">
        <dt className="text-muted-foreground">フック</dt>
        <dd>「肩こりのストレッチ、夜だけやっていませんか？」</dd>
        <dt className="text-muted-foreground">構成</dt>
        <dd>①問いかけのフック ②読者の本音を代わりに言う共感 ③昼休みにできる短いストレッチ3つ ④タイマーを使うなどでハードルを下げる ⑤LINEの案内</dd>
        <dt className="text-muted-foreground">反応</dt>
        <dd>いいね286、返信38</dd>
        <dt className="text-muted-foreground">集客導線</dt>
        <dd>置き場所=プロフィール文と固定投稿／CTA=「昼休みのストレッチ動画は、LINEで無料でどうぞ」／リンク先=公式LINE／オファー=昼休みストレッチ動画3本（無料）</dd>
        <dt className="text-muted-foreground">気づき</dt>
        <dd>事実=返信に「夜だけでした」「昼ならできそう」が多い／理由=多くの人に当てはまる行動を言い当て、解決策が小さく今日から試せる／自分なら=フックの型は借り、切り口（例: 座り方）は自分の内容に変える</dd>
      </dl>
    </details>
  );
}

/** APIの残り回数（直近24時間）。上限に近いときは注意の色にする */
export function QuotaMeter({ quota }: { quota: { kind: string; label: string; used: number; limit: number; remaining: number; low: boolean }[] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-3" data-testid="quota-meter">
      {quota.map((q) => (
        <li key={q.kind} className="rounded-xl border border-border bg-white px-3 py-2" data-kind={q.kind}>
          <p className="text-xs text-muted-foreground">{q.label}の残り（24時間）</p>
          <p className={cn("text-sm font-semibold tabular-nums", q.low && "text-warning")}>
            {q.remaining.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">/ {q.limit.toLocaleString()}回</span>
          </p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className={cn("h-full rounded-full", q.low ? "bg-warning" : "bg-sky")} style={{ width: `${Math.max(0, Math.min(100, (q.remaining / q.limit) * 100))}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

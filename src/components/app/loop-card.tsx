import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, RefreshCw } from "lucide-react";
import type { LoopFacts, LoopStepKey } from "@/lib/loop/status";
import { loopSteps } from "@/lib/loop/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STEP: Record<LoopStepKey, { label: string; feature: string; todo: string; href: string }> = {
  research: { label: "競合分析で「借りる型」を決める", feature: "A", todo: "横断比較を確定する", href: "/research" },
  publish: { label: "借りる型で投稿案を作り、予約・公開する", feature: "B", todo: "投稿案を作って予約する", href: "/drafts/new" },
  report: { label: "公開した投稿の結果を、改善レポートで見る", feature: "C", todo: "指標を取り込み、改善レポートを作る", href: "/reports" },
  next: { label: "改善案から、次の投稿案を作る", feature: "C→B", todo: "レポートの「この案で投稿を作る」を押す", href: "/reports" },
};

/** ホームの「ループ」カード: 3つの機能のつながりと、いまどこにいるか */
export function LoopCard({ facts, latestReportId }: { facts: LoopFacts; latestReportId: string | null }) {
  const { steps, completed, next } = loopSteps(facts);
  return (
    <Card data-testid="loop-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2"><RefreshCw className="h-4 w-4" />運用のループ</CardTitle>
          {completed && <Badge variant="success" data-testid="loop-complete">一周しました</Badge>}
        </div>
        <CardDescription>競合から借りた型で投稿し、結果を見て、次の投稿に生かす。これを繰り返すほど、投稿が良くなります。</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-2 md:grid-cols-4">
          {steps.map((s, i) => {
            const meta = STEP[s.key];
            const current = s.key === next;
            const href = s.key === "next" && latestReportId ? `/drafts/new?reportId=${latestReportId}&focus=0` : meta.href;
            return (
              <li
                key={s.key}
                className={cn("relative rounded-xl border p-3 text-sm", current ? "border-coral/60 bg-coral-soft" : "border-border bg-white")}
                data-testid="loop-step"
                data-step={s.key}
                data-done={s.done ? "1" : "0"}
              >
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {s.done ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : <Circle className="h-3.5 w-3.5" />}
                  {i + 1}. 機能{meta.feature}
                </p>
                <p className="mt-1 font-medium">{meta.label}</p>
                {s.key === "research" && facts.borrow && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">借りる型: {facts.borrow}</p>}
                {s.key === "publish" && facts.publishedFromResearch.length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">公開した投稿 {facts.publishedFromResearch.length}件</p>
                )}
                {current && (
                  <Link href={href} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-coral hover:underline" data-testid="loop-next">
                    次: {meta.todo}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

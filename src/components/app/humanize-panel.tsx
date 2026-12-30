import type { PostDraft, ScheduledPost } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { canHumanize, canRevertNatural } from "@/lib/drafts/humanize";
import { humanizeBatchAction, revertNaturalAction } from "@/server/draft-actions";
import { Sparkles } from "lucide-react";

export interface HumanizeParams {
  natural?: string;
  unscheduled?: string;
  reverted?: string;
}

/** 投稿案をまとめて自然な文に直す（1週間分・5パターンの画面で使う） */
export function HumanizePanel({ batchId, back, drafts, result }: { batchId: string; back: string; drafts: (PostDraft & { schedule: ScheduledPost | null })[]; result: HumanizeParams }) {
  const n = drafts.filter(canHumanize).length;
  const scheduled = drafts.filter((d) => canHumanize(d) && d.status === "scheduled").length;
  const revertable = drafts.filter(canRevertNatural).length;
  if (!n) return null;
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-white p-4 text-sm" data-testid="humanize-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-semibold">AIっぽい文章が気になるとき</p>
          <p className="text-xs text-muted-foreground">まだ公開していない{n}件を、本人が書いたような文にまとめて直します。あとで元に戻せます。</p>
          {scheduled > 0 && (
            <p className="mt-1 text-xs text-warning" data-testid="humanize-warning">
              予約中の{scheduled}件は、書き直すと予約が外れます。読んで確かめてから、もう一度予約してください。
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {revertable > 0 && (
            <form action={revertNaturalAction}>
              <input type="hidden" name="batchId" value={batchId} />
              <input type="hidden" name="back" value={back} />
              <Button type="submit" size="sm" variant="outline" data-testid="revert-natural">直す前の文に戻す（{revertable}件）</Button>
            </form>
          )}
          <form action={humanizeBatchAction}>
            <input type="hidden" name="batchId" value={batchId} />
            <input type="hidden" name="back" value={back} />
            <Button type="submit" size="sm" variant="secondary" data-testid="humanize">
              <Sparkles className="h-4 w-4" />AIっぽさをまとめて直す
            </Button>
          </form>
        </div>
      </div>
      {result.natural != null && (
        <p className="rounded-xl bg-green-50 px-4 py-2 text-success" role="status" data-testid="humanize-result">
          {Number(result.natural)}件を書き直しました。
          {Number(result.unscheduled) > 0 && `${Number(result.unscheduled)}件の予約を外したので、読んで確かめてから、もう一度予約してください。`}
        </p>
      )}
      {result.reverted != null && <p className="rounded-xl bg-green-50 px-4 py-2 text-success" role="status">{Number(result.reverted)}件を、直す前の文に戻しました。</p>}
    </div>
  );
}

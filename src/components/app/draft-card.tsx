import Link from "next/link";
import type { PostDraft } from "@prisma/client";
import { getPattern, CTA_TYPE_LABEL, type PatternKey } from "@/lib/patterns";
import { threadsLength } from "@/lib/checks/text";
import { aiStyleCheck, isOfferDraft, type CheckResult } from "@/lib/checks";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OfferPill, PatternPill } from "@/components/pattern-pill";
import { CheckList } from "@/components/app/check-list";
import { DraftStatusBadge } from "@/components/app/status-badge";
import { regenerateDraftAction } from "@/server/draft-actions";
import { AimNote, draftAim } from "@/components/app/aim-note";

/** 5パターンを並べて見るためのカード */
export function DraftCard({ draft, back }: { draft: PostDraft; back: string }) {
  const p = getPattern(draft.pattern as PatternKey);
  // AIっぽさの確認は、この機能より前に作った投稿案にも出す
  const saved = (draft.checks as unknown as CheckResult[] | null) ?? [];
  const checks = [...saved.filter((c) => c.id !== "ai_style"), aiStyleCheck([draft.body, ...draft.continuation].join("\n\n"))];
  const editable = draft.status === "draft" || draft.status === "approved" || draft.status === "failed";
  const offer = isOfferDraft(draft);
  return (
    <Card className="flex flex-col" data-testid="draft-card" data-pattern={p.key} data-kind={offer ? "offer" : "regular"}>
      <CardContent className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          {offer && <OfferPill />}
          <PatternPill pattern={p.key} />
          {!offer && <Badge variant="default">太くした要素: {p.thick.join("・")}</Badge>}
          <DraftStatusBadge status={draft.status} />
        </div>
        <AimNote aim={draftAim(draft)} compact />
        {draft.emphasisNote && <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">{draft.emphasisNote}</p>}
        <div className="whitespace-pre-wrap text-sm leading-relaxed">{draft.body}</div>
        {draft.continuation.map((c, i) => (
          <div key={i} className="border-l-2 border-sky pl-3 text-sm leading-relaxed text-muted-foreground">
            <p className="mb-1 text-[11px] font-semibold text-sky-800">続き {i + 1}（返信としてつなげます）</p>
            <p className="whitespace-pre-wrap">{c}</p>
          </div>
        ))}
        <div className="mt-auto space-y-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              本文 {threadsLength(draft.body)}/500字{draft.continuation.length > 0 && `・続き${draft.continuation.length}件`}
            </span>
            <span>CTA: {offer ? `${CTA_TYPE_LABEL.offer}（強）` : `${CTA_TYPE_LABEL[p.cta.type]}（${p.cta.strength}）`}</span>
          </div>
          <CheckList checks={checks} compact />
          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild size="sm">
              <Link href={`/drafts/${draft.id}`}>{editable ? "編集・予約する" : "開く"}</Link>
            </Button>
            {editable && draft.planDay == null && (
              <form action={regenerateDraftAction}>
                <input type="hidden" name="draftId" value={draft.id} />
                <input type="hidden" name="back" value={back} />
                <Button type="submit" size="sm" variant="outline">このパターンだけ作り直す</Button>
              </form>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

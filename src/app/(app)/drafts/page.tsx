import { planLabel } from "@/lib/drafts/week";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatTz } from "@/lib/time";
import { PATTERN_KEYS } from "@/lib/patterns";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { OfferPill, PatternPill } from "@/components/pattern-pill";
import { DraftStatusBadge } from "@/components/app/status-badge";
import { CalendarRange, PenSquare } from "lucide-react";
import { isOfferDraft } from "@/lib/checks";

export default async function DraftsPage() {
  const user = await requireUser();
  const drafts = await prisma.postDraft.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { schedule: { select: { runAt: true, status: true } } },
  });
  const batches = new Map<string, typeof drafts>();
  for (const d of drafts) {
    const key = d.batchId ?? d.id;
    batches.set(key, [...(batches.get(key) ?? []), d]);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">投稿案</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/drafts/week/new" data-testid="new-week"><CalendarRange className="h-4 w-4" />1週間分を作る</Link>
          </Button>
          <Button asChild>
            <Link href="/drafts/new"><PenSquare className="h-4 w-4" />新しく作る</Link>
          </Button>
        </div>
      </div>
      {batches.size === 0 && (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            まだ投稿案がありません。テーマを1つ決めて、5パターンの投稿案を作ってみましょう。
          </CardContent>
        </Card>
      )}
      {[...batches.entries()].map(([key, list]) => {
        const week = list[0].planDay != null;
        list.sort((a, b) => (week ? (a.planDay ?? 0) - (b.planDay ?? 0) || (a.plannedAt?.getTime() ?? 0) - (b.plannedAt?.getTime() ?? 0) : PATTERN_KEYS.indexOf(a.pattern) - PATTERN_KEYS.indexOf(b.pattern)));
        const href = week ? `/drafts/week/${list[0].batchId}` : list[0].batchId ? `/drafts/batch/${list[0].batchId}` : `/drafts/${list[0].id}`;
        return (
          <Card key={key}>
            <CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link href={href} className="font-semibold hover:underline">
                  {week ? `1週間分の投稿${list[0].plannedAt ? `（${formatTz(list[0].plannedAt, user.timezone, "M/d")}〜）` : ""}` : list[0].theme}
                </Link>
                <span className="text-xs text-muted-foreground">{formatTz(list[0].createdAt, user.timezone)}</span>
              </div>
              <ul className="divide-y divide-border">
                {list.map((d) => (
                  <li key={d.id}>
                    <Link href={`/drafts/${d.id}`} className="flex flex-wrap items-center gap-2 py-2 text-sm hover:bg-muted/50">
                      {d.planDay != null && <span className="min-w-12 text-xs text-muted-foreground">{planLabel(d)}</span>}
                      {isOfferDraft(d) && <OfferPill />}
                      {/* 誘導の投稿は、スマホでは型のラベルを省いて1行目を読めるようにする */}
                      <PatternPill pattern={d.pattern} className={isOfferDraft(d) ? "hidden sm:inline-flex" : undefined} />
                      <span className="min-w-0 flex-1 truncate">{d.hook}</span>
                      {d.schedule && d.schedule.status !== "canceled" && (
                        <span className="text-xs text-muted-foreground">{formatTz(d.schedule.runAt, user.timezone, "M/d HH:mm")}</span>
                      )}
                      <DraftStatusBadge status={d.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

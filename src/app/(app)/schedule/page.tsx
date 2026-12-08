import Link from "next/link";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatTz } from "@/lib/time";
import { getPattern } from "@/lib/patterns";
import { weekBalanceWarnings } from "@/lib/publishing/balance";
import { errorKindLabel, type ThreadsErrorKind } from "@/lib/threads/errors";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PatternPill } from "@/components/pattern-pill";
import { ScheduleStatusBadge } from "@/components/app/status-badge";
import { cancelScheduleAction, retryScheduleAction } from "@/server/draft-actions";
import { cn } from "@/lib/utils";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";

const WD = ["月", "火", "水", "木", "金", "土", "日"];

type SP = Awaited<ReturnType<typeof load>>[number];
function load(userId: string, where: object = {}) {
  return prisma.scheduledPost.findMany({
    where: { userId, ...where },
    orderBy: { runAt: "asc" },
    include: { draft: { select: { id: true, pattern: true, hook: true, continuation: true } } },
  });
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ view?: string; week?: string; error?: string; scheduled?: string; retried?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const view = sp.view === "list" ? "list" : "calendar";
  const tz = user.timezone;

  const tabs = (
    <div className="inline-flex rounded-full border border-border bg-white p-1 text-sm">
      {(["calendar", "list"] as const).map((v) => (
        <Link key={v} href={`/schedule?view=${v}`} className={cn("rounded-full px-4 py-1.5", view === v ? "bg-coral text-white" : "text-muted-foreground hover:bg-muted")}>
          {v === "calendar" ? "カレンダー" : "リスト"}
        </Link>
      ))}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">予約</h1>
        {tabs}
      </div>
      {sp.scheduled && <p className="rounded-xl bg-green-50 px-4 py-2 text-sm text-success" role="status">予約しました。時刻になると自動で公開されます。</p>}
      {sp.retried && <p className="rounded-xl bg-green-50 px-4 py-2 text-sm text-success" role="status">再実行を受け付けました。1分ほどで公開されます。</p>}
      {sp.error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-danger" role="alert">{sp.error}</p>}
      {user.account?.needsReauth && (
        <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-warning">Threadsとの連携が切れているため、予約は公開されません。設定から再連携してください。</p>
      )}
      {view === "list" ? <ListView userId={user.id} tz={tz} /> : <CalendarView userId={user.id} tz={tz} week={Number(sp.week ?? 0) || 0} />}
    </div>
  );
}

async function ListView({ userId, tz }: { userId: string; tz: string }) {
  const items = await load(userId, { status: { not: "canceled" } });
  const upcoming = items.filter((i) => i.status === "scheduled" || i.status === "publishing" || i.status === "failed");
  const done = items.filter((i) => i.status === "published").reverse().slice(0, 30);
  if (!items.length) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          まだ予約がありません。<Link href="/drafts/new" className="text-coral hover:underline">投稿案を作る</Link>
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      <Section title="これから・要対応" items={upcoming} tz={tz} empty="予約はありません" />
      <Section title="公開済み" items={done} tz={tz} empty="まだ公開した投稿はありません" />
    </div>
  );
}

function Section({ title, items, tz, empty }: { title: string; items: SP[]; tz: string; empty: string }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-2" data-testid="schedule-list">
          {items.map((i) => (
            <li key={i.id} className="flex flex-col gap-2 rounded-2xl border border-border bg-white p-4 sm:flex-row sm:items-center">
              <div className="w-36 shrink-0 text-sm font-semibold tabular-nums">
                {formatTz(i.status === "published" && i.publishedAt ? i.publishedAt : i.runAt, tz, "M/d（EEE）HH:mm")}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <PatternPill pattern={i.draft.pattern} />
                  <ScheduleStatusBadge status={i.status} />
                  {i.draft.continuation.length > 0 && <span className="text-xs text-muted-foreground">続き{i.draft.continuation.length}件</span>}
                </div>
                <Link href={`/drafts/${i.draft.id}`} className="block truncate text-sm hover:underline">{i.draft.hook}</Link>
                {i.status === "scheduled" && i.attempts > 0 && i.nextAttemptAt && (
                  <p className="text-xs text-warning">一時的なエラーのため {formatTz(i.nextAttemptAt, tz, "HH:mm")} に再試行します（{i.attempts}/3回目）</p>
                )}
                {i.status === "failed" && (
                  <p className="text-xs text-danger">
                    {errorKindLabel((i.errorKind ?? "transient") as ThreadsErrorKind)}
                    {i.lastError && <span className="text-muted-foreground">（詳細: {i.lastError}）</span>}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                {i.status === "scheduled" && (
                  <form action={cancelScheduleAction}>
                    <input type="hidden" name="scheduleId" value={i.id} />
                    <Button size="sm" variant="outline" type="submit">取り消す</Button>
                  </form>
                )}
                {i.status === "failed" && (
                  <>
                    <form action={retryScheduleAction}>
                      <input type="hidden" name="scheduleId" value={i.id} />
                      <Button size="sm" type="submit">再実行</Button>
                    </form>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/drafts/${i.draft.id}`}>直す</Link>
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function CalendarView({ userId, tz, week }: { userId: string; tz: string; week: number }) {
  const now = new Date();
  const todayYmd = formatInTimeZone(now, tz, "yyyy-MM-dd");
  const isoWd = Number(formatInTimeZone(now, tz, "i")); // 1=月
  const startNoon = new Date(fromZonedTime(`${todayYmd}T12:00:00`, tz).getTime() + ((1 - isoWd) + week * 7) * 86_400_000);
  const days = Array.from({ length: 7 }, (_, d) => formatInTimeZone(new Date(startNoon.getTime() + d * 86_400_000), tz, "yyyy-MM-dd"));
  const from = fromZonedTime(`${days[0]}T00:00:00`, tz);
  const to = new Date(fromZonedTime(`${days[6]}T00:00:00`, tz).getTime() + 86_400_000);
  const items = await load(userId, { status: { not: "canceled" }, runAt: { gte: from, lt: to } });
  const byDay = new Map<string, SP[]>();
  for (const i of items) {
    const k = formatInTimeZone(i.runAt, tz, "yyyy-MM-dd");
    byDay.set(k, [...(byDay.get(k) ?? []), i]);
  }
  const warnings = weekBalanceWarnings(items.filter((i) => i.status !== "failed").map((i) => i.draft.pattern));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Link href={`/schedule?view=calendar&week=${week - 1}`} className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground" aria-label="前の週">
          <ChevronLeft className="h-4 w-4" />前の週
        </Link>
        <span className="text-sm font-semibold">
          {days[0].slice(5).replace("-", "/")} 〜 {days[6].slice(5).replace("-", "/")}
          {week !== 0 && (
            <Link href="/schedule?view=calendar" className="ml-2 text-xs font-normal text-coral hover:underline">今週</Link>
          )}
        </span>
        <Link href={`/schedule?view=calendar&week=${week + 1}`} className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground" aria-label="次の週">
          次の週<ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      {warnings.map((w) => (
        <p key={w} className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-2 text-sm text-warning" data-testid="balance-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w}
        </p>
      ))}
      <div className="grid gap-2 md:grid-cols-7" data-testid="calendar">
        {days.map((d, idx) => {
          const list = byDay.get(d) ?? [];
          const isToday = d === todayYmd;
          return (
            <div key={d} className={cn("min-h-28 rounded-2xl border bg-white p-2", isToday ? "border-coral" : "border-border")}>
              <p className={cn("mb-1.5 text-xs font-semibold", isToday ? "text-coral-strong" : "text-muted-foreground")}>
                {Number(d.slice(8))}日（{WD[idx]}）
              </p>
              <ul className="space-y-1.5">
                {list.map((i) => {
                  const p = getPattern(i.draft.pattern);
                  return (
                    <li key={i.id}>
                      <Link
                        href={`/drafts/${i.draft.id}`}
                        className={cn("block rounded-lg border-l-4 px-2 py-1 text-xs hover:opacity-80", p.color.bg, p.color.border, i.status === "failed" && "ring-1 ring-danger")}
                        data-pattern={p.key}
                        title={`${p.label}: ${i.draft.hook}`}
                      >
                        <span className="font-semibold tabular-nums">{formatTz(i.runAt, tz, "HH:mm")}</span>
                        <span className={cn("ml-1", p.color.text)}>{p.label.replace("型", "")}</span>
                        {i.status === "published" && <span className="ml-1 text-success">✓</span>}
                        {i.status === "failed" && <span className="ml-1 text-danger">失敗</span>}
                        <span className="mt-0.5 block truncate text-foreground/80">{i.draft.hook}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

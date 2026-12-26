import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { recommendSlots } from "@/lib/publishing/recommend";
import { aiProvider } from "@/lib/ai/provider";
import { aiCostNote } from "@/lib/ai/cost-note";
import { aiUsageToday } from "@/lib/ai/usage";
import { addDays } from "@/lib/drafts/week";
import { formatTz } from "@/lib/time";
import { ConceptNote } from "@/components/app/concept-note";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WeekPlanForm } from "@/components/app/week-plan-form";
import { OfferPill, PatternPill } from "@/components/pattern-pill";
import { PATTERN_KEYS } from "@/lib/patterns";

export const maxDuration = 300;

export default async function NewWeekPlanPage() {
  const user = await requireUser();
  if (!user.concept) redirect("/onboarding/concept");
  const now = new Date();
  const tz = user.timezone;
  const today = formatTz(now, tz, "yyyy-MM-dd");
  const [slots, usage] = await Promise.all([recommendSlots(user.id, now), aiUsageToday(user.id)]);
  // おすすめの時間帯があれば、その時刻を毎日の投稿時刻の初期値にする
  const defaultTime = slots[0] ? formatTz(slots[0].at, tz, "HH:mm") : "07:30";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">1週間分の投稿を作る</h1>
          <p className="text-sm text-muted-foreground">7日分（1日1回または2回）をまとめて作ります。案件への誘導は1〜2回だけにして、ほかは5つの型を順に使います。</p>
        </div>
        <Link href="/drafts" className="text-sm text-coral hover:underline">作った投稿案の一覧</Link>
      </div>

      <ConceptNote concept={user.concept} />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardContent className="p-5">
            <WeekPlanForm defaultStart={addDays(today, 1)} minStart={today} defaultTime={defaultTime} defaultOffer={user.concept.offer} manual={aiProvider() === "manual"} />
            <p className="mt-3 text-xs text-muted-foreground">{aiProvider() === "manual" ? aiCostNote() : `${aiCostNote(usage)}`}</p>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>1週間の組み立て</CardTitle>
            <CardDescription>売り込みばかりにならないよう、価値を届ける投稿のあとに誘導を置きます</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-1.5">
              {PATTERN_KEYS.map((k) => <PatternPill key={k} pattern={k} />)}
            </div>
            <p className="text-muted-foreground">5つの型をすべて1回以上使います。余る枠には、これまで成績が一番良い型をもう1回使います。1日2回のときは、同じ日の2件を別の型・別のテーマにします。</p>
            <div className="flex items-center gap-2"><OfferPill /><span className="text-muted-foreground">は1日目には置かず、2回のときは間をあけます</span></div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

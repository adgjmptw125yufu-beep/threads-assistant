"use client";

import { useActionState, useState } from "react";
import { generateWeekAction, type GenerateState } from "@/server/draft-actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { CalendarRange } from "lucide-react";

export function WeekPlanForm({
  defaultStart,
  minStart,
  defaultTime,
  defaultOffer,
  manual,
}: {
  defaultStart: string;
  minStart: string;
  defaultTime: string;
  defaultOffer: string | null;
  manual: boolean;
}) {
  const [state, action, pending] = useActionState<GenerateState, FormData>(generateWeekAction, {});
  const [perDay, setPerDay] = useState<1 | 2>(1);
  const [time, setTime] = useState(defaultTime);
  const [time2, setTime2] = useState(defaultTime < "15:00" ? "20:00" : "07:30");
  const sameTime = perDay === 2 && time === time2;
  const rest = 7 * perDay;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="perDay" value={perDay} />
      <div className="space-y-1.5">
        <Label htmlFor="startDate">1日目の日付</Label>
        <Input id="startDate" name="startDate" type="date" required min={minStart} defaultValue={defaultStart} className="sm:w-1/2" />
      </div>

      <div className="space-y-2" role="group" aria-label="1日の投稿回数">
        <p className="text-sm font-medium">1日の投稿回数</p>
        <div className="flex gap-2">
          {([1, 2] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={perDay === n}
              onClick={() => setPerDay(n)}
              data-testid={`per-day-${n}`}
              className="flex-1 rounded-xl border border-border bg-white p-3 text-left text-sm aria-pressed:border-coral aria-pressed:bg-coral-soft"
            >
              <span className="font-semibold">1日{n}回</span>
              <span className="block text-xs text-muted-foreground">1週間で{7 * n}件</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="time">{perDay === 2 ? "投稿時刻（1つ目）" : "毎日の投稿時刻"}</Label>
          <Input id="time" name="time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
          <p className="text-xs text-muted-foreground">あとで1件ずつ変えられます</p>
        </div>
        {perDay === 2 && (
          <div className="space-y-1.5">
            <Label htmlFor="time2">投稿時刻（2つ目）</Label>
            <Input id="time2" name="time2" type="time" required value={time2} onChange={(e) => setTime2(e.target.value)} aria-invalid={sameTime} />
            {sameTime && <p className="text-xs text-danger">2つの時刻を別にしてください</p>}
          </div>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">案件に直接誘導する投稿の回数</legend>
        <div className="flex flex-wrap gap-2">
          {[
            { v: "1", label: "週1回", note: `残り${rest - 1}件は5つの型を使い分け` },
            { v: "2", label: "週2回", note: `残り${rest - 2}件は5つの型を使い分け` },
          ].map((o) => (
            <label key={o.v} className="flex min-w-[12rem] flex-1 cursor-pointer items-start gap-2 rounded-xl border border-border bg-white p-3 text-sm has-[:checked]:border-coral has-[:checked]:bg-coral-soft">
              <input type="radio" name="offerCount" value={o.v} defaultChecked={o.v === "1"} className="mt-1" data-testid={`offer-count-${o.v}`} />
              <span>
                <span className="font-semibold">{o.label}</span>
                <span className="block text-xs text-muted-foreground">{o.note}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="offer">誘導する案件（必須）</Label>
        <Textarea
          id="offer"
          name="offer"
          required
          maxLength={500}
          defaultValue={defaultOffer ?? ""}
          placeholder="例: 月4回のオンライン個別ケア（初回30分無料）。申し込みはプロフィールのリンクから"
        />
        <p className="text-xs text-muted-foreground">何を提供していて、どこから申し込めるかを書いてください。誘導の投稿でだけ使います</p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="topics">今週とくに扱いたい話題（任意）</Label>
        <Textarea id="topics" name="topics" maxLength={500} placeholder="例: 寒くなって肩がこりやすい時期。在宅ワークの人を意識したい" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || sameTime} data-testid="generate-week">
          <CalendarRange className="h-4 w-4" />
          {pending ? (manual ? "依頼文を用意しています…" : "AIが7日分を作っています…（1〜2分ほど）") : "1週間分の投稿を作る"}
        </Button>
        {state.error && <span className="text-sm text-danger" role="alert">{state.error}</span>}
      </div>
    </form>
  );
}

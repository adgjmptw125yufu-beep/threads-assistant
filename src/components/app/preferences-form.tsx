"use client";

import { useActionState } from "react";
import { savePreferences, type PrefsState } from "@/server/settings-actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";

const TIMEZONES = ["Asia/Tokyo", "Asia/Seoul", "Asia/Shanghai", "Asia/Singapore", "Asia/Bangkok", "Australia/Sydney", "Europe/London", "Europe/Paris", "America/New_York", "America/Chicago", "America/Los_Angeles", "Pacific/Honolulu", "UTC"];

export function PreferencesForm({ timezone, assistMode, notifyEmail }: { timezone: string; assistMode: "learning" | "quick"; notifyEmail: string | null }) {
  const [state, action, pending] = useActionState<PrefsState, FormData>(savePreferences, {});
  const zones = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];
  return (
    <form action={action} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="timezone">タイムゾーン</Label>
        <Select id="timezone" name="timezone" defaultValue={timezone}>
          {zones.map((z) => <option key={z} value={z}>{z}</option>)}
        </Select>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">競合分析のAIの使い方</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="assistMode" value="quick" defaultChecked={assistMode === "quick"} className="mt-1 accent-[var(--coral)]" />
          <span><b>時短モード</b>: AIが下書きし、あなたが直す</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="assistMode" value="learning" defaultChecked={assistMode === "learning"} className="mt-1 accent-[var(--coral)]" />
          <span><b>学習モード</b>: 先に自分で全部書き、書き終えたあとに「AIの見立て」と並べて比べる</span>
        </label>
        <p className="text-xs text-muted-foreground">どちらのモードでも「なぜ最後まで読んだか」はあなた自身が書きます。</p>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="notifyEmail">通知メール（任意）</Label>
        <Input id="notifyEmail" name="notifyEmail" type="email" defaultValue={notifyEmail ?? ""} placeholder="予約投稿の失敗などを知らせます" />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "保存中…" : "保存する"}</Button>
        {state.saved && <span className="text-sm text-success" role="status">保存しました</span>}
        {state.error && <span className="text-sm text-danger" role="alert">{state.error}</span>}
      </div>
    </form>
  );
}

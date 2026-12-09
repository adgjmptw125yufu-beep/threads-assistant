"use client";

import { useActionState } from "react";
import { generateDraftsAction, type GenerateState } from "@/server/draft-actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Sparkles } from "lucide-react";

export function DraftGenerateForm({
  defaultOffer,
  researchId,
  reportId,
  defaultTheme,
  focus,
}: {
  defaultOffer: string | null;
  researchId?: string | null;
  reportId?: string | null;
  defaultTheme?: string;
  focus?: string | null;
}) {
  const [state, action, pending] = useActionState<GenerateState, FormData>(generateDraftsAction, {});
  return (
    <form action={action} className="space-y-4">
      {researchId && <input type="hidden" name="researchId" value={researchId} />}
      {reportId && <input type="hidden" name="reportId" value={reportId} />}
      {focus && <input type="hidden" name="focus" value={focus} />}
      <div className="space-y-1.5">
        <Label htmlFor="theme">テーマ（必須）</Label>
        <Input id="theme" name="theme" required maxLength={200} defaultValue={defaultTheme} placeholder="例: 座り方で変わる肩こり" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="concern">ターゲットの悩み（必須）</Label>
        <Textarea id="concern" name="concern" required maxLength={500} placeholder="例: 夕方になると肩がガチガチ。ストレッチしても次の日には戻る" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="message">伝えたいこと（必須）</Label>
        <Textarea id="message" name="message" required maxLength={500} placeholder="例: 座り方を少し変えるだけで、肩の重さはかなり変わる" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="experience">体験談（任意・体験談型で使います）</Label>
        <Textarea id="experience" name="experience" maxLength={1000} placeholder="例: 会社員時代、毎日頭痛薬を飲んでいた。整体の先生に座り方を指摘されて…" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="offer">オファー（任意）</Label>
        <Input id="offer" name="offer" maxLength={300} defaultValue={defaultOffer ?? ""} placeholder="例: プロフィールのリンクから無料のセルフケア動画" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} data-testid="generate">
          <Sparkles className="h-4 w-4" />
          {pending ? "AIが5パターンを作っています…（30秒ほど）" : "5パターンの投稿案を作る"}
        </Button>
        {state.error && <span className="text-sm text-danger" role="alert">{state.error}</span>}
      </div>
    </form>
  );
}

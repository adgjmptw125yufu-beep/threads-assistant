"use client";

import { useActionState } from "react";
import { saveConcept, type ConceptFormState } from "@/server/concept-actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";

interface Props {
  initial?: { target: string; what: string; strengths: string; offer: string | null; tone: string; ngWords: string[] } | null;
  onboarding?: boolean;
}

const FIELDS = [
  { name: "target", label: "誰に", placeholder: "例: 30〜40代のデスクワークで肩こりに悩む会社員", multiline: false, required: true },
  { name: "what", label: "何を", placeholder: "例: 昼休み5分でできる肩こりストレッチと姿勢のコツ", multiline: false, required: true },
  { name: "strengths", label: "強み・実績", placeholder: "例: 整体師歴12年、延べ8,000人を施術。理学療法士の資格あり", multiline: true, required: true },
  { name: "offer", label: "オファー（任意）", placeholder: "例: 昼休みストレッチ動画3本（公式LINEで無料）", multiline: false, required: false },
  { name: "tone", label: "口調", placeholder: "例: やさしく、専門用語を使わない。です・ます調", multiline: false, required: true },
] as const;

export function ConceptForm({ initial, onboarding }: Props) {
  const [state, action, pending] = useActionState<ConceptFormState, FormData>(saveConcept, {});

  return (
    <form action={action} className="space-y-5">
      {onboarding && <input type="hidden" name="onboarding" value="1" />}
      {FIELDS.map((f) => {
        const defaultValue = (initial?.[f.name] as string | null | undefined) ?? "";
        const err = state.errors?.[f.name];
        return (
          <div key={f.name} className="space-y-1.5">
            <Label htmlFor={f.name}>
              {f.label}
              {f.required && <span className="ml-1 text-coral">*</span>}
            </Label>
            {f.multiline ? (
              <Textarea id={f.name} name={f.name} defaultValue={defaultValue} placeholder={f.placeholder} aria-invalid={!!err} />
            ) : (
              <Input id={f.name} name={f.name} defaultValue={defaultValue} placeholder={f.placeholder} aria-invalid={!!err} />
            )}
            {err && <p className="text-xs text-danger">{err}</p>}
          </div>
        );
      })}
      <div className="space-y-1.5">
        <Label htmlFor="ngWords">NGワード</Label>
        <Textarea
          id="ngWords"
          name="ngWords"
          defaultValue={initial?.ngWords.join("、") ?? ""}
          placeholder="例: 絶対、必ず痩せる、治る（カンマ・読点・改行で区切る）"
        />
        <p className="text-xs text-muted-foreground">投稿案に含まれていたら、自動チェックで知らせます。</p>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "保存中…" : onboarding ? "保存してはじめる" : "保存する"}
        </Button>
        {state.saved && <span className="text-sm text-success" role="status">保存しました</span>}
      </div>
    </form>
  );
}

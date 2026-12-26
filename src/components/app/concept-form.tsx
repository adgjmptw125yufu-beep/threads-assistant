"use client";

import { useActionState, useState } from "react";
import { saveConcept, type ConceptFormState } from "@/server/concept-actions";
import { CONCEPT_COUNT, CONCEPT_FIELDS, countFilled, parseConceptPaste, samplePostsFromCells, splitSamplePosts, type ConceptKey } from "@/lib/concept-fields";
import { visibleLength } from "@/lib/checks/text";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";

type ExtraKey = "strengths" | "offer" | "ngWords" | "samplePosts";
type Values = Record<ConceptKey | ExtraKey, string>;

interface Props {
  initial?: (Partial<Record<ConceptKey | "strengths" | "offer" | "samplePosts", string | null>> & { ngWords: string[] }) | null;
  onboarding?: boolean;
}

/** 12項目のすぐ下に置く補足の欄 */
const EXTRAS: Partial<Record<ConceptKey, { key: ExtraKey; label: string; hint: string; placeholder: string }>> = {
  character: {
    key: "strengths",
    label: "強み・実績（任意）",
    hint: "本当のことだけを書きます。AIは、ここやキャラクター設定にない実績や体験談を作りません。",
    placeholder: "例: 整体師歴12年、延べ8,000人を施術",
  },
  funnel: {
    key: "offer",
    label: "誘導する案件（任意）",
    hint: "投稿を作る画面の「誘導する案件」に、最初から入る文です。",
    placeholder: "例: 座り方の1分チェック（公式LINEで無料）",
  },
  avoid: {
    key: "ngWords",
    label: "NGワード（任意）",
    hint: "使いたくない言葉そのもの。投稿案に入っていたら自動チェックで止めます。カンマ・読点・改行で区切ります。",
    placeholder: "例: 絶対、必ず痩せる、今すぐ",
  },
};

export function ConceptForm({ initial, onboarding }: Props) {
  const [state, action, pending] = useActionState<ConceptFormState, FormData>(saveConcept, {});
  // 入力エラーで戻ったときに書いた内容が消えないよう、値は画面側で持つ
  const [values, setValues] = useState<Values>(() => ({
    ...(Object.fromEntries(CONCEPT_FIELDS.map((f) => [f.key, initial?.[f.key] ?? ""])) as Record<ConceptKey, string>),
    strengths: initial?.strengths ?? "",
    offer: initial?.offer ?? "",
    ngWords: initial?.ngWords.join("、") ?? "",
    samplePosts: initial?.samplePosts ?? "",
  }));
  const [paste, setPaste] = useState("");
  const [pasteResult, setPasteResult] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (key: keyof Values, v: string) => setValues((s) => ({ ...s, [key]: v }));
  const filled = countFilled(values);
  const sampleCount = splitSamplePosts(values.samplePosts).length;
  const errorCount = Object.keys(state.errors ?? {}).length;

  function readPaste() {
    const r = parseConceptPaste(paste);
    if (!r.ok) return setPasteResult({ ok: false, text: r.error });
    const { offer, ...fields } = r.values;
    setValues((s) => ({ ...s, ...fields, offer: s.offer || offer || "" }));
    setPaste("");
    setPasteResult({ ok: true, text: `${r.count}項目を下の欄に入れました。内容を確かめて、一番下のボタンで保存してください（まだ保存されていません）。` });
  }

  return (
    <div className="space-y-6">
      <details className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm" data-testid="concept-paste">
        <summary className="cursor-pointer font-medium">スプレッドシートからまとめて入れる</summary>
        <div className="mt-3 space-y-2">
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>コンセプト設計シートを開き、使いたい記入欄の「アカウント名」のマスをクリックします</li>
            <li>Shiftキーを押しながら、同じ列の「発信しないこと」のマスをクリックします（12マスが選ばれます）</li>
            <li>Ctrl＋C でコピーし、下の枠をクリックして Ctrl＋V で貼り付けます</li>
          </ol>
          <Textarea aria-label="シートの貼り付け" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="ここに貼り付け" className="max-h-48" />
          <Button type="button" variant="secondary" size="sm" onClick={readPaste} disabled={!paste.trim()}>
            下の欄に入れる
          </Button>
        </div>
      </details>
      {pasteResult && (
        <p className={`text-sm ${pasteResult.ok ? "text-success" : "text-danger"}`} role={pasteResult.ok ? "status" : "alert"} data-testid="paste-result">
          {pasteResult.text}
        </p>
      )}

      <form action={action} className="space-y-6">
        {onboarding && <input type="hidden" name="onboarding" value="1" />}
        <p className="text-sm text-muted-foreground" data-testid="concept-filled">
          {filled} / {CONCEPT_COUNT} 項目を記入済み（<span className="text-coral">*</span> は必須。ほかは、あとから埋めても大丈夫です）
        </p>
        {CONCEPT_FIELDS.map((f, i) => {
          const extra = EXTRAS[f.key];
          const err = state.errors?.[f.key];
          const extraErr = extra && state.errors?.[extra.key];
          return (
            <div key={f.key} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor={f.key}>
                  {i + 1}. {f.label}
                  {f.required && <span className="ml-1 text-coral">*</span>}
                </Label>
                <p id={`${f.key}-hint`} className="text-xs text-muted-foreground">{f.hint}</p>
                {f.key === "accountName" ? (
                  <Input id={f.key} name={f.key} value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} aria-describedby={`${f.key}-hint`} aria-invalid={!!err} />
                ) : (
                  <Textarea
                    id={f.key}
                    name={f.key}
                    value={values[f.key]}
                    onChange={(e) => set(f.key, e.target.value)}
                    rows={Math.min(14, Math.max(4, values[f.key].split("\n").length + 1))}
                    placeholder={f.placeholder}
                    aria-describedby={`${f.key}-hint`}
                    aria-invalid={!!err}
                  />
                )}
                {f.key === "bio" && values.bio && <p className="text-xs text-muted-foreground">{visibleLength(values.bio)}文字（150文字までが目安）</p>}
                {err && <p className="text-xs text-danger">{err}</p>}
              </div>
              {extra && (
                <div className="ml-4 space-y-1.5 border-l-2 border-border pl-4">
                  <Label htmlFor={extra.key}>{extra.label}</Label>
                  <p id={`${extra.key}-hint`} className="text-xs text-muted-foreground">{extra.hint}</p>
                  <Textarea
                    id={extra.key}
                    name={extra.key}
                    value={values[extra.key]}
                    onChange={(e) => set(extra.key, e.target.value)}
                    rows={2}
                    placeholder={extra.placeholder}
                    aria-describedby={`${extra.key}-hint`}
                    aria-invalid={!!extraErr}
                  />
                  {extraErr && <p className="text-xs text-danger">{extraErr}</p>}
                </div>
              )}
            </div>
          );
        })}
        <div className="space-y-1.5 border-t border-border pt-6">
          <Label htmlFor="samplePosts">お手本の投稿（任意）</Label>
          <p id="samplePosts-hint" className="text-xs text-muted-foreground">
            「こんな感じで書いてほしい」という投稿例を入れます。AIは書き方（1行目・改行・語りかけ方など）だけを参考にして、中身は新しく考えます。
            投稿と投稿のあいだには「---」だけの行を入れてください。表のマスをまとめてコピーして貼ると、自動で区切ります。
          </p>
          <Textarea
            id="samplePosts"
            name="samplePosts"
            value={values.samplePosts}
            onChange={(e) => set("samplePosts", e.target.value)}
            onPaste={(e) => {
              const cells = samplePostsFromCells(e.clipboardData.getData("text/plain"));
              if (!cells) return;
              e.preventDefault();
              const { selectionStart: a, selectionEnd: b, value } = e.currentTarget;
              const parts = [value.slice(0, a).trim(), cells, value.slice(b).trim()].filter(Boolean);
              set("samplePosts", parts.join("\n---\n"));
            }}
            rows={Math.min(20, Math.max(8, values.samplePosts.split("\n").length + 1))}
            placeholder={"1つ目の投稿\n---\n2つ目の投稿\n---\n3つ目の投稿"}
            aria-describedby="samplePosts-hint"
            aria-invalid={!!state.errors?.samplePosts}
          />
          {sampleCount > 0 && <p className="text-xs text-muted-foreground" data-testid="sample-count">{sampleCount}件のお手本として読み取っています</p>}
          {state.errors?.samplePosts && <p className="text-xs text-danger">{state.errors.samplePosts}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "保存中…" : onboarding ? "保存してはじめる" : "保存する"}
          </Button>
          {state.saved && !pending && <span className="text-sm text-success" role="status">保存しました。次に作る投稿から反映されます</span>}
          {errorCount > 0 && !pending && <span className="text-sm text-danger" role="alert">保存できていません。赤い文字の欄（{errorCount}か所）を直してください</span>}
        </div>
      </form>
    </div>
  );
}

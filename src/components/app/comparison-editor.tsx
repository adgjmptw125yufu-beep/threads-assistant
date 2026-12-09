"use client";

import { startTransition, useActionState, useState } from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { saveComparisonAction, type FormState } from "@/server/research-actions";
import type { ComparisonContent, ComparisonPoint } from "@/lib/research/core";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";

export interface EvidenceOption {
  label: string;
  username: string;
  hook: string;
}

type ListKey = "common" | "differences" | "gaps";
const LISTS: { key: ListKey; label: string; help: string }[] = [
  { key: "common", label: "① 共通点", help: "反応が取れた投稿に共通するフック・構成・導線" },
  { key: "differences", label: "② 違い", help: "反応の差がなぜ出たか（フォロワー数の差も考えて）" },
  { key: "gaps", label: "④ 空いているところ", help: "どのアカウントもやっていないこと" },
];

function EvidencePicker({ options, value, onChange, name }: { options: EvidenceOption[]; value: string[]; onChange: (v: string[]) => void; name: string }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-medium text-muted-foreground">
        根拠の投稿（{value.length}件選択中）{value.length === 0 && <span className="ml-1 text-danger">1件以上選んでください</span>}
      </legend>
      <div className="grid gap-1 sm:grid-cols-2">
        {options.map((o) => {
          const checked = value.includes(o.label);
          return (
            <label key={o.label} className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 text-xs ${checked ? "border-sky bg-sky-soft" : "border-border"}`}>
              <input
                type="checkbox"
                className="mt-0.5 h-3.5 w-3.5 accent-[var(--sky)]"
                checked={checked}
                aria-label={`${name}の根拠: @${o.username} ${o.hook}`}
                onChange={(e) => onChange(e.target.checked ? [...value, o.label] : value.filter((v) => v !== o.label))}
              />
              <span className="min-w-0">
                <span className="font-semibold">@{o.username}</span> <span className="line-clamp-1 text-muted-foreground">{o.hook}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ComparisonEditor({ researchId, initial, options }: { researchId: string; initial: ComparisonContent; options: EvidenceOption[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveComparisonAction, {});
  const [c, setC] = useState<ComparisonContent>(() => ({
    ...initial,
    common: initial.common.length ? initial.common : [{ point: "", evidence: [] }],
    differences: initial.differences.length ? initial.differences : [{ point: "", evidence: [] }],
    gaps: initial.gaps.length ? initial.gaps : [{ point: "", evidence: [] }],
  }));
  const setList = (k: ListKey, fn: (l: ComparisonPoint[]) => ComparisonPoint[]) => setC((x) => ({ ...x, [k]: fn(x[k]) }));

  return (
    <form
      className="space-y-6"
      data-testid="comparison-editor"
      // <form action> は送信後にチェックボックスを初期状態へ戻してしまい、画面と保存内容がずれるため自分で送る
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="researchId" value={researchId} />
      <input type="hidden" name="content" value={JSON.stringify(c)} />

      {LISTS.slice(0, 2).map((sec) => (
        <PointList key={sec.key} sec={sec} items={c[sec.key]} options={options} onChange={(fn) => setList(sec.key, fn)} />
      ))}

      <section className="space-y-3" data-section="borrow">
        <div>
          <h3 className="text-sm font-semibold">③ 借りる型</h3>
          <p className="text-xs text-muted-foreground">自分が使う型と、その理由</p>
        </div>
        <div className="space-y-3 rounded-xl border border-border p-3">
          <div className="space-y-1.5">
            <Label htmlFor="borrow-pattern">型</Label>
            <Input id="borrow-pattern" value={c.borrow.pattern} onChange={(e) => setC((x) => ({ ...x, borrow: { ...x.borrow, pattern: e.target.value } }))} placeholder="例: 問いかけのフック → 共感 → 小さな解決策 → LINEの案内" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="borrow-reason">理由</Label>
            <Textarea id="borrow-reason" value={c.borrow.reason} onChange={(e) => setC((x) => ({ ...x, borrow: { ...x.borrow, reason: e.target.value } }))} placeholder="例: 自分の読者は忙しい会社員なので、短く答えやすい入り口が合う" />
          </div>
          <EvidencePicker name="借りる型" options={options} value={c.borrow.evidence} onChange={(v) => setC((x) => ({ ...x, borrow: { ...x.borrow, evidence: v } }))} />
        </div>
      </section>

      <PointList sec={LISTS[2]} items={c.gaps} options={options} onChange={(fn) => setList("gaps", fn)} />

      <div className="sticky bottom-16 z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-xl bg-white/95 p-1 backdrop-blur md:bottom-0">
        <Button type="submit" name="intent" value="save" variant="outline" disabled={pending} data-testid="comparison-save">
          保存する
        </Button>
        <Button type="submit" name="intent" value="finalize" disabled={pending} data-testid="comparison-finalize">
          <CheckCircle2 className="h-4 w-4" />
          {pending ? "確認中…" : "確定する"}
        </Button>
        {state.error && (
          <span className="whitespace-pre-line text-sm text-danger" role="alert" data-testid="comparison-error">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}

function PointList({
  sec,
  items,
  options,
  onChange,
}: {
  sec: { key: ListKey; label: string; help: string };
  items: ComparisonPoint[];
  options: EvidenceOption[];
  onChange: (fn: (l: ComparisonPoint[]) => ComparisonPoint[]) => void;
}) {
  return (
    <section className="space-y-3" data-section={sec.key}>
      <div>
        <h3 className="text-sm font-semibold">{sec.label}</h3>
        <p className="text-xs text-muted-foreground">{sec.help}</p>
      </div>
      {items.map((it, i) => (
        <div key={i} className="space-y-2 rounded-xl border border-border p-3">
          <div className="flex items-start gap-2">
            <Textarea
              aria-label={`${sec.label} ${i + 1}`}
              value={it.point}
              onChange={(e) => onChange((l) => l.map((x, j) => (j === i ? { ...x, point: e.target.value } : x)))}
              className="min-h-16"
              placeholder="気づいたことを1つ"
            />
            <Button type="button" variant="ghost" size="sm" aria-label={`${sec.label} ${i + 1}を消す`} onClick={() => onChange((l) => l.filter((_, j) => j !== i))} disabled={items.length === 1}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <EvidencePicker name={`${sec.label} ${i + 1}`} options={options} value={it.evidence} onChange={(v) => onChange((l) => l.map((x, j) => (j === i ? { ...x, evidence: v } : x)))} />
        </div>
      ))}
      {items.length < 6 && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange((l) => [...l, { point: "", evidence: [] }])}>
          <Plus className="h-4 w-4" />
          項目を追加
        </Button>
      )}
    </section>
  );
}

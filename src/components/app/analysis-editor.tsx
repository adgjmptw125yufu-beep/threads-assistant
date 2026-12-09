"use client";

import { startTransition, useActionState, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { saveAnalysisAction, type AnalysisSaveState } from "@/server/research-actions";
import { POST_PATTERNS } from "@/lib/patterns";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";

export interface AnalysisInitial {
  hook: string;
  structure: { role: string; device: string; text_excerpt?: string }[];
  funnelPlacement: string;
  funnelCta: string;
  funnelLinkTarget: string;
  funnelOffer: string;
  funnelVerified: boolean;
  insightFact: string;
  insightReason: string;
  insightIfMe: string;
  whyReadToEnd: string;
  pattern: string | null;
}

const ROLES = ["フック", "共感", "具体策・価値", "ハードル下げ", "行動案内", "問いかけ", "体験談", "実績・根拠"];

function Field({ id, label, required, help, children }: { id: string; label: string; required?: boolean; help?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="ml-1 text-coral">*</span>}
      </Label>
      {children}
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  );
}

export function AnalysisEditor({ postId, initial, isAiDraft }: { postId: string; initial: AnalysisInitial; isAiDraft: boolean }) {
  const [state, action, pending] = useActionState<AnalysisSaveState, FormData>(saveAnalysisAction, {});
  const [steps, setSteps] = useState(initial.structure.length ? initial.structure : [{ role: "フック", device: "", text_excerpt: "" }]);

  const update = (i: number, patch: Partial<(typeof steps)[number]>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) =>
    setSteps((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const c = [...s];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  return (
    <form
      className="space-y-6"
      data-testid="analysis-editor"
      // <form action> だと送信後に入力が初期値へ戻るため、エラーのときに書いた内容が消えないよう自分で送る
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="postId" value={postId} />
      <input type="hidden" name="structure" value={JSON.stringify(steps)} />
      <datalist id="structure-roles">
        {ROLES.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>

      {isAiDraft && (
        <p className="rounded-xl border border-sky/40 bg-sky-soft px-4 py-3 text-sm" role="note">
          AIの下書きです。投稿を読み返して、違うところを直してから保存してください。保存すると「本人の確認」が済んだことになります。
        </p>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">フックと構成</h3>
        <Field id="hook" label="反応が取れている投稿のフック（1行目）" required help="本文の1行目をそのまま入れています">
          <Input id="hook" name="hook" defaultValue={initial.hook} />
        </Field>
        <div className="space-y-2">
          <p className="text-sm font-medium">
            投稿の構成（役割＋仕掛け）<span className="ml-1 text-coral">*</span>
          </p>
          <p className="text-xs text-muted-foreground">1段ずつ「役割」と「何のための文か（仕掛け）」を書きます。例: ①フック → ②共感 → ③具体策 → ④ハードル下げ → ⑤行動案内</p>
          <ol className="space-y-2" data-testid="structure-steps">
            {steps.map((s, i) => (
              <li key={i} className="grid grid-cols-[2rem_1fr] gap-2 rounded-xl border border-border p-2 sm:grid-cols-[2rem_10rem_1fr_auto]">
                <span className="pt-2 text-center text-sm font-semibold text-muted-foreground">{"①②③④⑤⑥⑦⑧⑨⑩⑪⑫"[i]}</span>
                <Input aria-label={`${i + 1}段目の役割`} list="structure-roles" value={s.role} onChange={(e) => update(i, { role: e.target.value })} placeholder="役割" />
                <Input
                  aria-label={`${i + 1}段目の仕掛け`}
                  className="col-start-2 sm:col-start-auto"
                  value={s.device}
                  onChange={(e) => update(i, { device: e.target.value })}
                  placeholder="何のための文か（例: 読者の本音を代わりに言う）"
                />
                <div className="col-start-2 flex gap-1 sm:col-start-auto">
                  <Button type="button" variant="ghost" size="sm" aria-label={`${i + 1}段目を上へ`} onClick={() => move(i, -1)} disabled={i === 0}>
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" aria-label={`${i + 1}段目を下へ`} onClick={() => move(i, 1)} disabled={i === steps.length - 1}>
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" aria-label={`${i + 1}段目を消す`} onClick={() => setSteps((x) => x.filter((_, j) => j !== i))} disabled={steps.length === 1}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                {s.text_excerpt ? <p className="col-start-2 text-xs text-muted-foreground sm:col-span-3">本文: 「{s.text_excerpt}」</p> : null}
              </li>
            ))}
          </ol>
          {steps.length < 12 && (
            <Button type="button" variant="outline" size="sm" onClick={() => setSteps((s) => [...s, { role: "", device: "", text_excerpt: "" }])}>
              <Plus className="h-4 w-4" />
              段を追加
            </Button>
          )}
        </div>
        <Field id="pattern" label="近い投稿パターン" help="5つのパターンのうち、いちばん近いもの">
          <Select id="pattern" name="pattern" defaultValue={initial.pattern ?? ""}>
            <option value="">選ばない</option>
            {POST_PATTERNS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">集客導線</h3>
        <p className="text-xs text-muted-foreground">本文やプロフィールから読み取れないものは「不明」と書いてください。</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="funnelPlacement" label="置き場所" required>
            <Input id="funnelPlacement" name="funnelPlacement" defaultValue={initial.funnelPlacement} placeholder="例: プロフィール文と固定投稿" />
          </Field>
          <Field id="funnelCta" label="CTA" required>
            <Input id="funnelCta" name="funnelCta" defaultValue={initial.funnelCta} placeholder="例: 昼休みのストレッチ動画は、LINEで無料でどうぞ" />
          </Field>
          <Field id="funnelLinkTarget" label="リンク先" required>
            <Input id="funnelLinkTarget" name="funnelLinkTarget" defaultValue={initial.funnelLinkTarget} placeholder="例: 公式LINE" />
          </Field>
          <Field id="funnelOffer" label="オファー" required>
            <Input id="funnelOffer" name="funnelOffer" defaultValue={initial.funnelOffer} placeholder="例: 昼休みストレッチ動画3本（無料）" />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="funnelVerified" defaultChecked={initial.funnelVerified} className="h-4 w-4 accent-[var(--coral)]" />
          実際に登録して、オファーの中身を確認した
        </label>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">自分の気づき（事実 → 理由 → 自分なら）</h3>
        <Field id="insightFact" label="事実（どんな反応か）" required>
          <Textarea id="insightFact" name="insightFact" defaultValue={initial.insightFact} placeholder="例: 返信に「夜だけでした」「昼ならできそう」が多い" />
        </Field>
        <Field id="insightReason" label="理由（なぜそうなったか）" required>
          <Textarea id="insightReason" name="insightReason" defaultValue={initial.insightReason} placeholder="例: 多くの人に当てはまる行動を言い当て、解決策が小さく今日から試せる" />
        </Field>
        <Field id="insightIfMe" label="自分なら（どう真似して、どこを変えるか）" required>
          <Textarea id="insightIfMe" name="insightIfMe" defaultValue={initial.insightIfMe} placeholder="例: フックの型は借り、切り口（例: 座り方）は自分の内容に変える" />
        </Field>
      </section>

      <section className="space-y-3 rounded-2xl border border-coral/30 bg-coral-soft/40 p-4">
        <Field id="whyReadToEnd" label="なぜ最後まで読んだか（あなたの感想）" required help="読み手として、続きを読んだ理由を自分の言葉で書いてください。ここはAIが下書きしません。">
          <Textarea id="whyReadToEnd" name="whyReadToEnd" defaultValue={initial.whyReadToEnd} className="bg-white" placeholder="例: 自分も夜だけやっていて、図星だったから" />
        </Field>
      </section>

      <div className="sticky bottom-16 z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-xl bg-white/95 p-1 backdrop-blur md:bottom-0">
        <Button type="submit" name="intent" value="stay" disabled={pending} data-testid="analysis-save">
          {pending ? "保存中…" : "保存する"}
        </Button>
        <Button type="submit" name="intent" value="list" variant="outline" disabled={pending} data-testid="analysis-save-list">
          保存して一覧へ
        </Button>
        {state.error && (
          <span className="text-sm text-danger" role="alert">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}

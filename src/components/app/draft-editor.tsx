"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runChecks, hasFailures, type CheckContext } from "@/lib/checks";
import { splitForThreads, THREADS_TEXT_LIMIT, threadsLength } from "@/lib/checks/text";
import { getPattern, CTA_TYPE_LABEL, type PatternKey } from "@/lib/patterns";
import { rewriteDraftAction, saveDraftAction, scheduleDraftAction, type DraftEdit } from "@/server/draft-actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { CheckList } from "@/components/app/check-list";
import { cn } from "@/lib/utils";
import { Plus, Scissors, Sparkles, Trash2 } from "lucide-react";

export interface EditorProps {
  draftId: string;
  pattern: PatternKey;
  body: string;
  continuation: string[];
  ctaType: string;
  ctaStrength: string;
  ctaText: string;
  isMadeWithAi: boolean;
  checkContext: CheckContext;
  slots: { label: string; value: string; reason: string }[];
  defaultRunAt: string;
  minRunAt: string;
  timezone: string;
  /** コピー＆貼り付けモードで戻ってきた書き直し（まだ保存していない） */
  pendingRewrite?: { body: string; continuation: string[]; ctaText: string; changeNote: string } | null;
}

const CHIPS = ["AIっぽさを消す", "もっと短く", "共感を強く", "フックを強く", "具体例を足す"];

function Counter({ text }: { text: string }) {
  const n = threadsLength(text);
  return (
    <span className={cn("text-xs tabular-nums", n > THREADS_TEXT_LIMIT ? "font-semibold text-danger" : "text-muted-foreground")} data-testid="char-count">
      {n}/{THREADS_TEXT_LIMIT}
    </span>
  );
}

export function DraftEditor(props: EditorProps) {
  const router = useRouter();
  const p = getPattern(props.pattern);
  const rw = props.pendingRewrite;
  const [body, setBody] = useState(rw?.body ?? props.body);
  const [continuation, setContinuation] = useState<string[]>(rw?.continuation ?? props.continuation);
  const [ctaText, setCtaText] = useState(rw?.ctaText ?? props.ctaText);
  const [isMadeWithAi, setIsMadeWithAi] = useState(props.isMadeWithAi);
  const [runAt, setRunAt] = useState(props.defaultRunAt);
  const [instruction, setInstruction] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error" | "info"; text: string } | null>(
    rw ? { kind: "ok", text: `AIが書き直しました: ${rw.changeNote}（まだ保存されていません）` } : null,
  );
  const [dirty, setDirty] = useState(!!rw);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  const checks = useMemo(
    () => runChecks({ pattern: props.pattern, body, continuation, ctaType: props.ctaType, ctaStrength: props.ctaStrength, ctaText }, props.checkContext),
    [body, continuation, ctaText, props.pattern, props.ctaType, props.ctaStrength, props.checkContext],
  );
  const blocked = hasFailures(checks);
  const edit = (): DraftEdit => ({ draftId: props.draftId, body, continuation, ctaText, isMadeWithAi });
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
  };

  const run = (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setMessage(null);
    start(async () => {
      try {
        await fn();
      } finally {
        setBusy(null);
      }
    });
  };

  const split = () => {
    const parts = [body, ...continuation].map((t) => t.trim()).filter(Boolean).flatMap((t) => splitForThreads(t));
    const [first = "", ...rest] = parts;
    const added = rest.length - continuation.filter((c) => c.trim()).length;
    setBody(first);
    setContinuation(rest);
    setDirty(true);
    setMessage({ kind: "info", text: added > 0 ? `続きに分けました（公開すると、親投稿への返信としてつながります）` : "分ける必要はありませんでした" });
  };

  const rewrite = (ins: string) =>
    run("rewrite", async () => {
      const r = await rewriteDraftAction(edit(), ins);
      if (!r.ok) return setMessage({ kind: "error", text: r.error });
      setBody(r.body);
      setContinuation(r.continuation);
      setCtaText(r.ctaText);
      setDirty(true);
      setMessage({ kind: "ok", text: `AIが書き直しました: ${r.changeNote}（まだ保存されていません）` });
    });

  const save = () =>
    run("save", async () => {
      const r = await saveDraftAction(edit());
      if (!r.ok) return setMessage({ kind: "error", text: r.error });
      setDirty(false);
      setMessage({ kind: "ok", text: "保存しました" });
      router.refresh();
    });

  const schedule = () =>
    run("schedule", async () => {
      const r = await scheduleDraftAction(edit(), runAt);
      if (!r.ok) return setMessage({ kind: "error", text: r.error });
      router.push("/schedule?view=list&scheduled=1");
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="body">本文（1行目がフック）</Label>
            <Counter text={body} />
          </div>
          <Textarea id="body" value={body} onChange={(e) => change(setBody)(e.target.value)} className="min-h-64 leading-relaxed" data-testid="body" />
        </div>

        {continuation.map((c, i) => (
          <div key={i} className="space-y-1.5 border-l-2 border-sky pl-3">
            <div className="flex items-center justify-between">
              <Label htmlFor={`cont-${i}`}>続き {i + 1}（返信としてつなげます）</Label>
              <div className="flex items-center gap-2">
                <Counter text={c} />
                <button
                  type="button"
                  className="text-muted-foreground hover:text-danger"
                  aria-label={`続き${i + 1}を削除`}
                  onClick={() => change(setContinuation)(continuation.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            <Textarea
              id={`cont-${i}`}
              value={c}
              onChange={(e) => change(setContinuation)(continuation.map((x, j) => (j === i ? e.target.value : x)))}
              className="min-h-28 leading-relaxed"
              data-testid={`continuation-${i}`}
            />
          </div>
        ))}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={split} data-testid="split">
            <Scissors className="h-4 w-4" />500字を超えた分を続きに分ける
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => change(setContinuation)([...continuation, ""])} disabled={continuation.length >= 10}>
            <Plus className="h-4 w-4" />続きを追加
          </Button>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ctaText">
            CTA（{CTA_TYPE_LABEL[p.cta.type]}・強さ{p.cta.strength}）
          </Label>
          <Input id="ctaText" value={ctaText} onChange={(e) => change(setCtaText)(e.target.value)} maxLength={300} />
          <p className="text-xs text-muted-foreground">本文の最後に入れる一言です。本文の中にも同じ言葉を入れてください。</p>
        </div>

        <div className="space-y-2 rounded-2xl border border-border p-4">
          <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="h-4 w-4 text-coral" />AIに直してもらう</p>
          <div className="flex flex-wrap gap-2">
            {CHIPS.map((c) => (
              <Button key={c} type="button" size="sm" variant="secondary" disabled={pending} onClick={() => rewrite(c)} data-testid={`rewrite-${c}`}>
                {c}
              </Button>
            ))}
          </div>
          <div className="flex gap-2">
            <Input value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="自由に指示（例: 語尾をやわらかく）" maxLength={200} />
            <Button type="button" size="sm" variant="outline" disabled={pending || !instruction.trim()} onClick={() => rewrite(instruction)}>
              送る
            </Button>
          </div>
          {busy === "rewrite" && <p className="text-xs text-muted-foreground">AIが書き直しています…</p>}
        </div>

        {message && (
          <p
            role={message.kind === "error" ? "alert" : "status"}
            className={cn("rounded-xl px-4 py-2 text-sm", message.kind === "error" ? "bg-red-50 text-danger" : message.kind === "ok" ? "bg-green-50 text-success" : "bg-sky-soft text-sky-900")}
          >
            {message.text}
          </p>
        )}
      </div>

      <aside className="space-y-4">
        <div className="space-y-2 rounded-2xl border border-border bg-white p-4">
          <p className="text-sm font-semibold">投稿前チェック</p>
          <CheckList checks={checks} />
        </div>

        <div className="space-y-3 rounded-2xl border border-border bg-white p-4">
          <p className="text-sm font-semibold">承認して予約する</p>
          <div className="flex flex-wrap gap-1.5">
            {props.slots.map((s) => (
              <button
                key={s.value}
                type="button"
                title={s.reason}
                onClick={() => setRunAt(s.value)}
                className={cn("rounded-full border px-2.5 py-1 text-xs", runAt === s.value ? "border-coral bg-coral-soft text-coral-strong" : "border-border hover:bg-muted")}
              >
                {s.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">{props.slots[0]?.reason}</p>
          <div className="space-y-1">
            <Label htmlFor="runAt">日時（{props.timezone}）</Label>
            <Input id="runAt" type="datetime-local" value={runAt} min={props.minRunAt} onChange={(e) => setRunAt(e.target.value)} data-testid="run-at" />
          </div>
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={isMadeWithAi} onChange={(e) => change(setIsMadeWithAi)(e.target.checked)} className="mt-0.5 accent-[var(--coral)]" />
            <span>Threadsで「AIで作成」ラベルを付ける（任意）</span>
          </label>
          <Button type="button" className="w-full" disabled={pending || blocked} onClick={schedule} data-testid="schedule">
            {busy === "schedule" ? "予約しています…" : "この内容で予約する"}
          </Button>
          {blocked && <p className="text-xs text-danger">チェックで「要修正」があるため予約できません</p>}
          <Button type="button" variant="outline" className="w-full" disabled={pending || !dirty} onClick={save} data-testid="save">
            {busy === "save" ? "保存しています…" : dirty ? "下書きを保存" : "保存済み"}
          </Button>
        </div>
      </aside>
    </div>
  );
}

"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/input";
import { submitAiAnswerAction, type AnswerState } from "@/server/ai-actions";

/** 依頼文をクリップボードにコピーするボタン */
export function CopyPromptButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          // クリップボードが使えないとき（http など）は、依頼文の欄を選んで手でコピーしてもらう
          const el = document.getElementById("ai-prompt") as HTMLTextAreaElement | null;
          el?.select();
          document.execCommand?.("copy");
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }}
      data-testid="copy-prompt"
    >
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      {copied ? "コピーしました" : "依頼文をコピー"}
    </Button>
  );
}

/** AIの回答を貼り戻すフォーム */
export function AnswerForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState<AnswerState, FormData>(submitAiAnswerAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="space-y-1.5">
        <Label htmlFor="answer">AIの回答（コードブロックごと、そのまま貼り付けてOK）</Label>
        <Textarea
          id="answer"
          name="answer"
          rows={10}
          defaultValue={state.text}
          placeholder={'```json\n{ ... }\n```'}
          className="font-mono text-xs"
          data-testid="ai-answer"
          required
        />
      </div>
      {state.error && (
        <p className="rounded-xl border border-danger/30 bg-red-50 px-3 py-2 text-sm text-danger" role="alert" data-testid="ai-answer-error">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} data-testid="submit-answer">
        {pending ? "読み取り中…" : "回答を読み取って続ける"}
      </Button>
    </form>
  );
}

import { AsyncLocalStorage } from "node:async_hooks";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AiError } from "./errors";

/**
 * コピー＆貼り付けモード（AI_PROVIDER=manual）。APIを呼ばないので従量課金がかからない。
 *
 * 1. runAiTask が呼ばれると、依頼文を AiRequest に保存し、AiManualPending を投げる
 * 2. 画面（/ai/[id]）で利用者が依頼文を claude.ai に貼り、返ってきたJSONを貼り戻す
 * 3. 同じ処理（resume）をもう一度動かす。そのとき runAiTask は、貼り戻された回答をAPIの代わりに使う
 */
export class AiManualPending extends AiError {
  constructor(public readonly requestId: string) {
    super("manual", "waiting for a pasted answer");
    this.name = "AiManualPending";
  }
}

export function isManualPending(e: unknown): e is AiManualPending {
  return e instanceof AiManualPending;
}

const SYSTEM_FOR_CHAT = [
  "あなたは日本語でThreads運用を支援するアシスタントです。",
  "根拠のないこと・推測で埋めたことは書かず、わからない項目は「不明」としてください。",
].join("\n");

const OUTPUT_RULE = [
  "# 出力のしかた（大事）",
  "- 上の「出力は次のJSONのみ」の形のJSONだけを、```json で始まるコードブロック1つで出力してください",
  "- 説明文・前置き・コメント（/* */ や //）は付けないでください",
].join("\n");

/** claude.ai にそのまま貼れる依頼文 */
export function chatPrompt(prompt: string, feedback?: string | null): string {
  const parts = [SYSTEM_FOR_CHAT, "", prompt.trim(), "", OUTPUT_RULE];
  if (feedback) parts.push("", "# 前回の出力の問題点", feedback, "この点を直して、もう一度出力してください。");
  return parts.join("\n");
}

export async function createManualRequest(
  userId: string,
  task: string,
  prompt: string,
  vars: Record<string, unknown>,
  feedback?: string | null,
): Promise<string> {
  const r = await prisma.aiRequest.create({
    data: { userId, task, prompt: chatPrompt(prompt, feedback), vars: vars as Prisma.InputJsonValue, feedback: feedback ?? null },
  });
  return r.id;
}

/* ---------- 貼り戻された回答を、続きの処理の中だけで使う ---------- */

interface Provided {
  task: string;
  value: unknown;
  used: boolean;
}
const store = new AsyncLocalStorage<Provided>();

/** 貼り戻された回答を、fn の中の「最初の同じ種類のAI呼び出し」に1回だけ渡す */
export function withManualAnswer<T>(task: string, value: unknown, fn: () => Promise<T>): Promise<T> {
  return store.run({ task, value, used: false }, fn);
}

/** runAiTask から呼ぶ: 使える回答があれば取り出す（2回目以降の呼び出しには渡さない） */
export function takeManualAnswer(task: string): { value: unknown } | null {
  const p = store.getStore();
  if (!p || p.used || p.task !== task) return null;
  p.used = true;
  return { value: p.value };
}

/* ---------- 貼り付けた文字からJSONを取り出す ---------- */

export function parsePastedJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const t = text.trim();
  if (!t) return { ok: false, error: "AIの回答を貼り付けてください" };
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let body = fenced ? fenced[1] : t;
  const start = body.search(/[{[]/);
  const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
  if (start >= 0 && end < start) return { ok: false, error: "JSONが途中で切れています。回答が途中で切れていないか確かめて、もう一度コピーしてください" };
  if (start < 0) return { ok: false, error: "回答の中にJSON（{ から始まる部分）が見つかりません。AIの回答をすべてコピーして貼り付けてください" };
  body = body.slice(start, end + 1);
  try {
    return { ok: true, value: JSON.parse(body) };
  } catch {
    // よくある崩れ（末尾のカンマ・コメント）だけ直して、もう一度読む
    const fixed = body
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/,\s*([}\]])/g, "$1");
    try {
      return { ok: true, value: JSON.parse(fixed) };
    } catch {
      return { ok: false, error: "JSONとして読み取れませんでした。回答が途中で切れていないか確かめて、もう一度コピーしてください" };
    }
  }
}

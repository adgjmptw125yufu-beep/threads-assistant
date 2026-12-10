import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type * as z from "zod/v4";
import { env } from "@/lib/env";
import { AiError } from "./errors";
import { renderPrompt } from "./prompts";
import { runMockTask } from "./mock";
import { aiProvider } from "./provider";
import { createManualRequest, takeManualAnswer, AiManualPending } from "./manual";

/**
 * AI呼び出しの共通入口。
 * - 出力は JSON（構造化出力）で受け取り、zod で検証する
 * - 検証に失敗したら1回だけ作り直し、それでも失敗したらエラー（仕様 第8章）
 * - AI_PROVIDER=mock のときは APIを呼ばず、決まった形の出力を返す
 */
export interface AiTask<S extends z.ZodType> {
  /** prompts/<name>.md */
  name: string;
  /** コピー＆貼り付けモードで、依頼を誰のものとして保存するか */
  userId: string;
  vars: Record<string, unknown>;
  schema: S;
  /** スキーマだけでは表せない検証（件数など）。問題があればメッセージを返す */
  validate?: (out: z.infer<S>) => string | null;
  maxTokens?: number;
}

const SYSTEM = [
  "あなたは日本語でThreads運用を支援するアシスタントです。",
  "指示されたJSONスキーマに沿った出力だけを返してください。",
  "根拠のないこと・推測で埋めたことは書かず、わからない項目は「不明」としてください。",
].join("\n");

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!client) {
    const key = env().ANTHROPIC_API_KEY;
    if (!key) throw new AiError("config", "ANTHROPIC_API_KEY is not set");
    client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 120_000 });
  }
  return client;
}

async function callClaude<S extends z.ZodType>(task: AiTask<S>, prompt: string, feedback?: string): Promise<z.infer<S>> {
  const content = feedback ? `${prompt}\n\n# 前回の出力の問題点\n${feedback}\nこの点を直して、もう一度出力してください。` : prompt;
  let res;
  try {
    res = await anthropic().beta.messages.parse({
      model: env().AI_MODEL,
      max_tokens: task.maxTokens ?? 16000,
      // 安全分類で断られたときは、サーバー側で自動的に別モデルで作り直す
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(task.schema) },
      system: SYSTEM,
      messages: [{ role: "user", content }],
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new AiError("api", "rate limited");
    if (e instanceof Anthropic.AuthenticationError) throw new AiError("config", "invalid API key");
    if (e instanceof Anthropic.BadRequestError) throw new AiError("api", `bad request: ${e.message}`);
    if (e instanceof Anthropic.APIError) throw new AiError("api", `API error ${e.status}`);
    throw new AiError("invalid_output", e instanceof Error ? e.message : String(e));
  }
  if (res.stop_reason === "refusal") throw new AiError("refusal", "refused");
  if (res.stop_reason === "max_tokens") throw new AiError("invalid_output", "output truncated (max_tokens)");
  if (res.parsed_output == null) throw new AiError("invalid_output", "no parsed output");
  return res.parsed_output as z.infer<S>;
}

export async function runAiTask<S extends z.ZodType>(task: AiTask<S>): Promise<z.infer<S>> {
  const provider = aiProvider();
  if (provider === "manual") return runManualTask(task);
  if (provider === "mock") {
    const out = task.schema.parse(runMockTask(task.name, task.vars));
    const problem = task.validate?.(out);
    if (problem) throw new AiError("invalid_output", problem);
    return out;
  }

  const prompt = await renderPrompt(task.name, task.vars);
  let feedback: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await callClaude(task, prompt, feedback);
      const parsed = task.schema.safeParse(raw);
      if (!parsed.success) {
        feedback = "出力がスキーマに合っていませんでした。";
        continue;
      }
      const problem = task.validate?.(parsed.data);
      if (!problem) return parsed.data;
      feedback = problem;
    } catch (err) {
      if (err instanceof AiError && err.kind === "invalid_output" && attempt === 0) {
        feedback = "出力が途中で切れたか、形式が正しくありませんでした。";
        continue;
      }
      throw err;
    }
  }
  throw new AiError("invalid_output", feedback ?? "invalid output");
}

/**
 * コピー＆貼り付けモード: 貼り戻された回答があればそれを検証して使い、なければ依頼を作って止める。
 * 検証に通らなければ、問題点を書き足した依頼を作り直す（APIのときの「1回作り直す」と同じ）。
 */
async function runManualTask<S extends z.ZodType>(task: AiTask<S>): Promise<z.infer<S>> {
  const provided = takeManualAnswer(task.name);
  let feedback: string | null = null;
  if (provided) {
    const parsed = task.schema.safeParse(provided.value);
    if (parsed.success) {
      feedback = task.validate?.(parsed.data) ?? null;
      if (!feedback) return parsed.data;
    } else {
      feedback = "出力が指定のJSONの形に合っていませんでした（項目の名前・種類を、指示のとおりにしてください）。";
    }
  }
  const prompt = await renderPrompt(task.name, task.vars);
  const id = await createManualRequest(task.userId, task.name, prompt, task.vars, feedback);
  throw new AiManualPending(id);
}

import { env } from "@/lib/env";

export type AiProvider = "manual" | "anthropic" | "mock";

// Next.js はルートとサーバーアクションでモジュールを別々に読み込むことがあるので、切り替えは globalThis に置く
const g = globalThis as { __aiProviderOverride?: AiProvider | null };

/** AIの使い方。既定は manual（APIを呼ばない＝従量課金なし） */
export function aiProvider(): AiProvider {
  return g.__aiProviderOverride ?? env().AI_PROVIDER;
}

/** テスト用（E2E_TEST_HOOKS のときだけ API から呼ばれる） */
export function setAiProviderOverride(p: AiProvider | null) {
  g.__aiProviderOverride = p;
}

import { aiProvider } from "@/lib/ai/provider";

/** AIのボタンの横に出す説明。manual（従量課金なし）なら回数ではなく「コピー＆貼り付けで無料」と出す */
export function aiCostNote(usage?: { used: number; limit: number }): string {
  if (aiProvider() === "manual") return "claude.ai にコピー＆貼り付けで頼みます（無料）";
  return usage ? `AIを1回使います（今日 ${usage.used}/${usage.limit}）` : "AIを1回使います";
}

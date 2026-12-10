export type AiErrorKind = "limit" | "invalid_output" | "refusal" | "api" | "config" | "manual";

export class AiError extends Error {
  constructor(
    public readonly kind: AiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export function aiErrorMessage(e: unknown): string {
  if (e instanceof AiError) {
    switch (e.kind) {
      case "limit":
        return "今日のAIの利用上限に達しました。明日また使えます（上限は設定で変えられます）。";
      case "invalid_output":
        return "AIの出力が形式に合わず、作り直しても直りませんでした。もう一度お試しください。";
      case "refusal":
        return "AIがこの内容の作成を断りました。テーマや表現を変えてお試しください。";
      case "manual":
        return "AIへの依頼を作りました。依頼文をコピーして claude.ai に貼り、答えを貼り戻してください。";
      case "config":
        return "AIの設定（APIキーなど）が不足しています。管理者に確認してください。";
      default:
        return "AIの呼び出しに失敗しました。少し待ってからお試しください。";
    }
  }
  return "AIの呼び出しに失敗しました。少し待ってからお試しください。";
}

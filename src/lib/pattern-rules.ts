import type { PatternKey } from "@/lib/patterns";

/**
 * AIを使わない、決まりごとによる投稿パターンの分類（コピー＆貼り付けモードの自動分類に使う）。
 * 精度はAIより低いので、投稿一覧で手で直せるようにしている。
 */
export function ruleClassify(text: string): { pattern: PatternKey; reason: string } {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  if (/[①②③]|^\s*[0-9]+[.．)、]/m.test(text)) return { pattern: "howto", reason: "番号付きの手順・箇条書きがあるため" };
  if (/(以前|前のわたし|になる前|年前|きっかけ|昔の(私|わたし|自分))/.test(text)) return { pattern: "story", reason: "過去 → きっかけ → 今 の流れがあるため" };
  if (/(どっち|何分|何年|何回|ですか[？?]|派[？?])/.test(first) || /コメントで教えて/.test(text)) return { pattern: "question", reason: "答えやすい問いかけで返信を求めているため" };
  if (/(ありますよね|ませんか|日|瞬間|ですよね)/.test(first) || /(わかる|同じように感じ|わかります)/.test(text)) return { pattern: "empathy", reason: "読み手の場面や本音を言い当てているため" };
  return { pattern: "hook", reason: "上のどれにも当てはまらないため（1行目で止める投稿として分類）" };
}

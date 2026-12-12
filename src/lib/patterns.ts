/**
 * 5つの投稿パターン（仕様 6.1）。アプリ内の唯一の定義元。
 * どのパターンも「フック → 共感 → 価値 → 行動」の流れは同じで、違うのは「どこを太くするか」。
 */
export type PatternKey = "hook" | "empathy" | "question" | "howto" | "story";
export type Element = "フック" | "共感" | "価値" | "行動";
/** offer は「案件への直接誘導」（1週間分のプランの誘導投稿だけで使う） */
export type CtaType = "follow" | "reply" | "save" | "profile" | "offer";
export type CtaStrength = "小" | "中" | "強";

export interface PostPatternDef {
  key: PatternKey;
  label: string;
  /** 太くする要素 */
  thick: Element[];
  /** 使う要素 */
  use: Element[];
  /** 薄くする要素 */
  thin: Element[];
  /** いちばん大事にすること */
  principle: string;
  cta: { type: CtaType; strength: CtaStrength; label: string };
  /** 何の指標で成果を見るか（仕様 7.3） */
  goalMetrics: ("views" | "engagementRate" | "replyRate" | "spreadRate" | "followerGrowth")[];
  /** Tailwind の色クラス。文字は通常の文字色にし、パターンの色は点・背景・枠で見せる（色の見分けやすさを検証済みの5色） */
  color: { bg: string; text: string; border: string; dot: string };
}

export const POST_PATTERNS: readonly PostPatternDef[] = [
  {
    key: "hook",
    label: "フック重視型",
    thick: ["フック"],
    use: ["価値"],
    thin: ["共感", "行動"],
    principle: "1行目の意外性で止める。本文で回収する",
    cta: { type: "follow", strength: "中", label: "中（フォロー）" },
    goalMetrics: ["views", "followerGrowth"],
    color: { bg: "bg-pat-hook/10", text: "text-foreground", border: "border-pat-hook/40", dot: "bg-pat-hook" },
  },
  {
    key: "empathy",
    label: "共感型",
    thick: ["共感"],
    use: ["フック", "行動"],
    thin: ["価値"],
    principle: "場面と本音を、代わりに言葉にする",
    cta: { type: "reply", strength: "小", label: "小（返信）" },
    goalMetrics: ["replyRate"],
    color: { bg: "bg-pat-empathy/10", text: "text-foreground", border: "border-pat-empathy/40", dot: "bg-pat-empathy" },
  },
  {
    key: "question",
    label: "問いかけ型",
    thick: ["行動"],
    use: ["フック", "共感"],
    thin: ["価値"],
    principle: "答えやすい問いで、会話を始める",
    cta: { type: "reply", strength: "小", label: "小（返信）" },
    goalMetrics: ["replyRate"],
    color: { bg: "bg-pat-question/10", text: "text-foreground", border: "border-pat-question/40", dot: "bg-pat-question" },
  },
  {
    key: "howto",
    label: "有益ノウハウ型",
    thick: ["価値"],
    use: ["フック", "行動"],
    thin: ["共感"],
    principle: "明日から真似できるやり方を届ける",
    cta: { type: "save", strength: "小", label: "小（保存）" },
    goalMetrics: ["spreadRate"],
    color: { bg: "bg-pat-howto/10", text: "text-foreground", border: "border-pat-howto/40", dot: "bg-pat-howto" },
  },
  {
    key: "story",
    label: "体験談型",
    thick: ["共感"],
    use: ["フック", "価値", "行動"],
    thin: [],
    principle: "過去 → きっかけ → 現在で、人を見せる",
    cta: { type: "profile", strength: "中", label: "中（プロフィール）" },
    goalMetrics: ["views", "followerGrowth"],
    color: { bg: "bg-pat-story/10", text: "text-foreground", border: "border-pat-story/40", dot: "bg-pat-story" },
  },
] as const;

export const PATTERN_KEYS = POST_PATTERNS.map((p) => p.key) as PatternKey[];

export function getPattern(key: PatternKey): PostPatternDef {
  const p = POST_PATTERNS.find((x) => x.key === key);
  if (!p) throw new Error(`Unknown pattern: ${key}`);
  return p;
}

export const CTA_TYPE_LABEL: Record<CtaType, string> = {
  follow: "フォロー",
  reply: "返信",
  save: "保存",
  profile: "プロフィール",
  offer: "案件への誘導",
};

/** AIプロンプトに差し込むための表（Markdown） */
export function patternsAsMarkdownTable(): string {
  const head =
    "| 投稿パターン | 太くする要素 | 使う要素 | 薄くする要素 | いちばん大事にすること | 合うCTA（強さ） |\n|---|---|---|---|---|---|";
  const rows = POST_PATTERNS.map(
    (p) =>
      `| ${p.label}（${p.key}） | ${p.thick.join("・")} | ${p.use.join("・")} | ${p.thin.length ? p.thin.join("・") : "なし"} | ${p.principle} | ${p.cta.label} |`,
  );
  return [head, ...rows].join("\n");
}

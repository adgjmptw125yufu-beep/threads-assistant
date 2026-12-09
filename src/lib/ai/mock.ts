/**
 * 開発・テスト用のモックAI。APIキーなしで画面とロジックを動かすため、
 * 入力（テーマなど）から決まった形の出力を作る。本物のAIの代わりではない。
 */
import type { AiDraft } from "./schemas";

type Vars = Record<string, unknown>;
type PatternKey = AiDraft["pattern"];

const str = (v: unknown, fallback = "") => (typeof v === "string" && v.trim() ? v.trim() : fallback);
const short = (s: string, n: number) => (Array.from(s).length > n ? Array.from(s).slice(0, n).join("") : s);

function mockDraft(pattern: PatternKey, vars: Vars): AiDraft {
  const theme = short(str(vars.theme, "毎日の小さな習慣"), 14);
  const concern = short(str(vars.concern, "続かない"), 18);
  const message = str(vars.message, "小さく始めれば、今日から変えられる");
  const experience = str(vars.experience, "これまで多くの方の相談に乗ってきました");
  const offer = str(vars.offer);

  switch (pattern) {
    case "hook": {
      const hook = `${theme}、実は「回数」で変わります`;
      const body = [
        hook,
        "",
        `長い時間をかけるより、短く何度も。${message}。`,
        "",
        "1回30秒でいいので、1日3回に分けてみてください。",
        "",
        "こういう小さなコツを毎日発信しています。気になる方はフォローしてくださいね。",
      ].join("\n");
      return {
        pattern,
        hook,
        body,
        continuation: [],
        cta: { type: "follow", strength: "中", text: "気になる方はフォローしてくださいね" },
        emphasis_note: "1行目で「時間ではなく回数」という意外性を出し、本文で短く回収しました",
      };
    }
    case "empathy": {
      const hook = `「${concern}」って、ひとりで抱えていませんか？`;
      const body = [
        hook,
        "",
        "「ちゃんとやらなきゃ」と思うほど、つい後回しにしてしまう。",
        "気づけば夜になって、また自分を責めてしまう。そんな日、ありますよね。",
        "",
        "でもそれ、あなたの意志が弱いからではないんです。",
        "",
        "同じように感じている方、よかったら返信で教えてください。",
      ].join("\n");
      return {
        pattern,
        hook,
        body,
        continuation: [],
        cta: { type: "reply", strength: "小", text: "よかったら返信で教えてください" },
        emphasis_note: "読者の場面と心の声を代わりに言葉にし、共感を本文の中心にしました",
      };
    }
    case "question": {
      const hook = `${theme}、朝と夜どっち派ですか？`;
      const body = [
        hook,
        "",
        `${concern}と感じている方ほど、タイミングで続けやすさが変わります。`,
        "",
        "わたしは「朝の歯みがきのあと」に決めてから続くようになりました。",
        "",
        "あなたは朝と夜、どっちにやっていますか？コメントで教えてください。",
      ].join("\n");
      return {
        pattern,
        hook,
        body,
        continuation: [],
        cta: { type: "reply", strength: "小", text: "コメントで教えてください" },
        emphasis_note: "最後に一言で答えられる二択の問いを置き、行動（返信）を太くしました",
      };
    }
    case "howto": {
      const hook = `${theme}を楽にする3つのコツ`;
      const body = [
        hook,
        "",
        "① 始める時間を決める（例: 昼休みの最初の5分）",
        "② タイマーを1分だけかける",
        "③ できた日はカレンダーに丸をつける",
        "",
        `${message}。まずは①だけでも大丈夫です。`,
        "",
        "あとで見返せるように、保存しておいてくださいね。",
      ].join("\n");
      return {
        pattern,
        hook,
        body,
        continuation: [],
        cta: { type: "save", strength: "小", text: "保存しておいてくださいね" },
        emphasis_note: "明日から真似できる手順を①②③で示し、価値を本文の中心にしました",
      };
    }
    case "story": {
      const hook = `以前のわたしも「${short(concern, 10)}」側でした`;
      const body = [
        hook,
        "",
        `以前は${theme}について、何から手をつければいいのかわからずにいました。`,
        "",
        `きっかけは、ある方の「完璧じゃなくていい」という一言です。${experience}。`,
        "",
        `今は「${short(message, 24)}」と自信を持って伝えられます。`,
        "",
        offer ? `くわしいことはプロフィールにまとめています（${short(offer, 20)}）。` : "くわしいことはプロフィールにまとめています。",
      ].join("\n");
      return {
        pattern,
        hook,
        body,
        continuation: [],
        cta: { type: "profile", strength: "中", text: "くわしいことはプロフィールにまとめています" },
        emphasis_note: "過去 → きっかけ → 現在の流れで、人柄が伝わるようにしました",
      };
    }
  }
}

function mockRewrite(vars: Vars): { draft: AiDraft; change_note: string } {
  const draft = vars.draft as AiDraft;
  const instruction = str(vars.instruction);
  const lines = draft.body.split("\n");
  let body = draft.body;
  let note = "指示に合わせて整えました";

  if (/短く|短め|削/.test(instruction)) {
    // 1行目・最初の段落・最後の段落（CTA）だけを残す
    const paras = draft.body.split(/\n{2,}/);
    body = [paras[0], paras[1], paras[paras.length - 1]].filter((p, i, a) => p && a.indexOf(p) === i).join("\n\n");
    note = "途中の段落を削り、短くしました";
  } else if (/共感/.test(instruction)) {
    body = [lines[0], "", "「わかってはいるけど、できない」。そう感じる日、ありますよね。", ...lines.slice(1)].join("\n");
    note = "1行目のあとに、読者の本音を代弁する一文を足しました";
  } else if (/フック|1行目/.test(instruction)) {
    const hook = `実は、${short(lines[0].replace(/^実は、?/, ""), 26)}`;
    body = [hook, ...lines.slice(1)].join("\n");
    note = "1行目に「実は」を入れて意外性を強めました";
  } else if (/具体/.test(instruction)) {
    body = `${draft.body}\n\n例えば、昼休みの最初の5分だけ、と決めるだけでも続きやすくなります。`;
    note = "具体例を1つ足しました";
  }
  const hook = body.split("\n")[0];
  return { draft: { ...draft, body, hook }, change_note: note };
}

export function runMockTask(name: string, vars: Vars): unknown {
  switch (name) {
    case "post-drafts": {
      const targets = (vars.target_keys as PatternKey[] | undefined) ?? ["hook", "empathy", "question", "howto", "story"];
      return { drafts: targets.map((p) => mockDraft(p, vars)) };
    }
    case "post-rewrite":
      return mockRewrite(vars);
    case "pattern-classify":
      return {
        items: ((vars.post_list as { id: string; text: string }[]) ?? []).map((p) => {
          const pattern = mockClassify(p.text);
          return { id: p.id, pattern, reason: `（モック）本文の特徴から${pattern}と判断しました` };
        }),
      };
    case "improvement-report":
      return mockReport(vars);
    default:
      throw new Error(`No mock for AI task: ${name}`);
  }
}

/** モック用の簡単な分類（本物はAIが判断する） */
export function mockClassify(text: string): PatternKey {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  if (/[①②③]|^\s*[0-9]+[.．)]/m.test(text)) return "howto";
  if (/(以前|前のわたし|になる前|年前|きっかけ)/.test(text)) return "story";
  if (/(どっち|何分|何年|ですか？|派？)/.test(first) || /コメントで教えて/.test(text)) return "question";
  if (/(ありますよね|ませんか|日|瞬間)/.test(first) || /わかる|同じように感じ/.test(text)) return "empathy";
  return "hook";
}

interface ReportVars {
  metrics_summary_json?: {
    sample?: { posts: number; tentative: boolean };
    patterns?: { pattern: PatternKey; label: string; posts: number; engagementRate: number | null; avgViews: number | null }[];
    top_posts?: { post_id: string; hook: string; views: number; engagementRate: number | null }[];
    bottom_posts?: { post_id: string; hook: string; views: number; engagementRate: number | null }[];
    timing?: { best_slots?: string[] };
    overview?: { engagementRate: number | null; avgViews: number | null; followerGrowth: number | null; posts: number };
  };
  cross_comparison?: { borrow?: string | null; gaps?: string[] };
}

const pct = (r: number | null | undefined) => (r == null ? "—" : `${(r * 100).toFixed(1)}%`);

function mockReport(varsIn: Record<string, unknown>) {
  const v = varsIn as ReportVars;
  const d = v.metrics_summary_json ?? {};
  const tentative = d.sample?.tentative ?? true;
  const conf = tentative ? "仮説" : "根拠あり";
  const top = d.top_posts?.[0];
  const bottom = d.bottom_posts?.[0];
  const pats = (d.patterns ?? []).filter((p) => p.posts > 0).sort((a, b) => (b.engagementRate ?? 0) - (a.engagementRate ?? 0));
  const best = pats[0];
  const worst = pats[pats.length - 1];
  const slots = d.timing?.best_slots?.length ? d.timing.best_slots : ["火 21:00", "木 12:15", "土 21:00"];
  const o = d.overview;
  return {
    summary: `今期は${o?.posts ?? 0}件投稿し、平均表示回数は${Math.round(o?.avgViews ?? 0)}回、エンゲージメント率は${pct(o?.engagementRate)}でした。${best ? `${best.label}が${pct(best.engagementRate)}でいちばん反応を集めています。` : ""}`,
    wins: top ? [{ point: `「${top.hook}」がよく読まれた`, post_id: top.post_id, evidence: `表示回数${top.views}回・エンゲージメント率${pct(top.engagementRate)}` }] : [],
    losses: bottom ? [{ point: `「${bottom.hook}」は反応が少なかった`, post_id: bottom.post_id, evidence: `表示回数${bottom.views}回・エンゲージメント率${pct(bottom.engagementRate)}` }] : [],
    improvements: [
      {
        what: best ? `${best.label}の投稿を週2回に増やす` : "5パターンを1回ずつ試す",
        why: best ? `${best.label}のエンゲージメント率が${pct(best.engagementRate)}で最も高いため` : "まだ比べられるデータが少ないため",
        how: "同じテーマで、1行目だけ変えた投稿を2つ作って比べる",
        metric: "エンゲージメント率",
        evidence: best ? `${best.label} ${pct(best.engagementRate)}（${best.posts}件）` : `投稿数${o?.posts ?? 0}件`,
        confidence: conf,
      },
      {
        what: "1行目に数字を入れる",
        why: "上位の投稿のフックに数字が入っていることが多いため",
        how: "「3つのコツ」「30秒」のように、1行目に具体的な数字を1つ入れる",
        metric: "表示回数",
        evidence: top ? `上位投稿の表示回数${top.views}回` : "上位投稿のデータ待ち",
        confidence: conf,
      },
      {
        what: `${slots[0]}の時間帯に投稿を寄せる`,
        why: "この時間帯の平均エンゲージメント率が高いため",
        how: "来週の投稿のうち2件をこの時間帯に予約する",
        metric: "エンゲージメント率",
        evidence: `よく反応された時間帯: ${slots.slice(0, 2).join("、")}`,
        confidence: conf,
      },
    ],
    borrow_gap_review: [
      ...(v.cross_comparison?.borrow ? [{ kind: "借りる型" as const, item: v.cross_comparison.borrow, status: "未試行" as const, result: "まだ試せていません。来週1回試しましょう" }] : []),
      ...((v.cross_comparison?.gaps ?? []).slice(0, 2).map((g) => ({ kind: "空いているところ" as const, item: g, status: "未試行" as const, result: "まだ試せていません" }))),
    ],
    next_week_plan: [
      { pattern: (best?.pattern ?? "howto") as PatternKey, count: 2, suggested_slots: slots.slice(0, 2), theme_hint: "昼休みにできる肩こりケア" },
      { pattern: (worst && worst !== best ? worst.pattern : "empathy") as PatternKey, count: 1, suggested_slots: [slots[2] ?? slots[0]], theme_hint: "夕方の肩の重さ" },
      { pattern: "question" as PatternKey, count: 1, suggested_slots: [slots[1] ?? slots[0]], theme_hint: "ストレッチは朝派？夜派？" },
      { pattern: "story" as PatternKey, count: 1, suggested_slots: [slots[0]], theme_hint: "整体師になったきっかけ" },
    ],
  };
}

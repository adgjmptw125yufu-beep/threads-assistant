import { ruleClassify } from "@/lib/pattern-rules";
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
        aim: `${theme}に悩む人に、「長くやらなきゃ」という思い込みに気づいてもらう。1行目の意外性で手を止めてもらい、続きを読んだ人のフォローをねらう。`,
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
        aim: `「${concern}」と感じている人に、後回しにして自分を責めてしまう夜を思い出してもらう。本音を代わりに言葉にして、「わかる」という返信をねらう。`,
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
        aim: `${theme}を続けたい人に、自分がいつやっているかを思い出してもらう。朝か夜かの二択で答えやすくして、返信（会話）をねらう。`,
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
        aim: `${theme}を始めたいけれど何からやればいいかわからない人に、今日からできる一歩を知ってもらう。手順を①②③にして見返しやすくし、保存をねらう。`,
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
        aim: `「${short(concern, 10)}」と悩んでいる人に、自分も同じだった過去を重ねてもらう。変われたきっかけを見せて人柄を伝え、プロフィールを見てもらうことをねらう。`,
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
  } else if (/AIっぽ/.test(instruction)) {
    body = ["ちょっと聞いてください", ...lines.slice(1)].join("\n");
    note = "話し言葉に直しました";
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

function borrowReview(item: string, hr: NonNullable<ReportVars["cross_comparison"]>["handoff_results"]) {
  const r = hr?.from_research;
  const o = hr?.others;
  if (!r || r.posts === 0) return { kind: "借りる型" as const, item, status: "未試行" as const, result: "まだ試せていません。来週1回試しましょう" };
  const views = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n)}回`);
  return {
    kind: "借りる型" as const,
    item,
    status: "試行済み" as const,
    result: `借りる型で作った投稿${r.posts}件の平均表示回数は${views(r.avgViews)}（それ以外は${views(o?.avgViews)}）。件数が少ないので、あと数回試して確かめましょう`,
  };
}

const WEEK_TOPICS = ["朝のこわばり", "昼休みの5分", "夕方の重さ", "寝る前の習慣", "座り方のくせ", "スマホを見る姿勢", "休日のリセット", "通勤電車の立ち方", "おやつ休憩", "会議が続く日", "お風呂の時間", "週末のまとめ寝", "カバンの重さ", "目の疲れ"];

/** 1週間分の投稿プラン（モック）。誘導1件なら5日目、2件なら4日目と7日目に置く */
function mockWeekPlan(vars: Vars) {
  const offerCount = Number(vars.offer_count) === 2 ? 2 : 1;
  const offerDays = offerCount === 2 ? [4, 7] : [5];
  const perDay = Number(vars.per_day) === 2 ? 2 : 1;
  const best = (str(vars.best_pattern) || "howto") as PatternKey;
  const regularPatterns: PatternKey[] = ["hook", "empathy", "howto", "question", "story", ...(perDay === 2 ? (["hook", "empathy", "howto", "question", "story"] as const) : []), ...(perDay === 2 || offerCount === 1 ? [best] : [])];
  const offer = str(vars.offer, "個別のご相談");
  let r = 0;
  const posts = Array.from({ length: 7 * perDay }, (_, i) => {
    const day = Math.floor(i / perDay) + 1;
    const slot = (i % perDay) + 1;
    const theme = WEEK_TOPICS[i];
    if (slot === 1 && offerDays.includes(day)) {
      const hook = `${short(offer, 16)}を始めた理由`;
      const cta = "くわしくはプロフィールのリンクからどうぞ";
      const body = [
        hook,
        "",
        `${str(vars.target_short, "同じ悩みを持つ方")}から「ひとりだと続かない」という声をよくいただきます。`,
        "",
        `そこで、${offer}を用意しました。`,
        "合う方: 自分のペースで少しずつ変えたい方",
        "合わない方: すぐに結果だけがほしい方",
        "",
        cta,
      ].join("\n");
      return { day, slot, kind: "offer" as const, pattern: "story" as PatternKey, theme: `${theme}と${short(offer, 10)}`, hook, body, continuation: [], cta_text: cta, emphasis_note: "合う人・合わない人を書いて、押し売りにならないようにしました", aim: "価値を届ける投稿が続いたあとなので、案件を知ってもらう日にしました" };
    }
    const pattern = regularPatterns[r++ % regularPatterns.length];
    const d = mockDraft(pattern, { ...vars, theme, concern: `${theme}がつらい`, message: "小さく始めれば、今日から変えられる", offer: "" });
    return { day, slot, kind: "regular" as const, pattern, theme, hook: d.hook, body: d.body, continuation: d.continuation, cta_text: d.cta.text, emphasis_note: d.emphasis_note, aim: `${getPatternLabel(pattern)}で、${theme}の悩みに寄りそう日にしました` };
  });
  return { week_theme: `${str(vars.target_short, "読者")}の1週間を少し楽にする`, posts };
}

const PATTERN_LABELS: Record<PatternKey, string> = { hook: "フック重視型", empathy: "共感型", question: "問いかけ型", howto: "有益ノウハウ型", story: "体験談型" };
const getPatternLabel = (k: PatternKey) => PATTERN_LABELS[k];

export function runMockTask(name: string, vars: Vars): unknown {
  switch (name) {
    case "week-plan":
      return mockWeekPlan(vars);
    case "post-drafts": {
      const targets = (vars.target_keys as PatternKey[] | undefined) ?? ["hook", "empathy", "question", "howto", "story"];
      return { drafts: targets.map((p) => mockDraft(p, vars)) };
    }
    case "post-humanize":
      return {
        posts: (vars.posts as { no: number; body: string; continuation: string[]; cta_text: string }[]).map((p) => ({
          no: p.no,
          body: p.body.replace(/^(実は、?)?/, "ちょっと聞いてください。"),
          continuation: p.continuation,
          cta_text: p.cta_text,
        })),
      };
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
    case "post-analysis":
      return mockPostAnalysis(vars);
    case "cross-comparison":
      return mockComparison(vars);
    case "reply-summary":
      return mockReplySummary(vars);
    default:
      throw new Error(`No mock for AI task: ${name}`);
  }
}

/** モック用の簡単な分類（本物はAIが判断する） */
export function mockClassify(text: string): PatternKey {
  return ruleClassify(text).pattern;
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
  cross_comparison?: {
    borrow?: string | null;
    gaps?: string[];
    handoff_results?: Record<"from_research" | "from_report" | "others", { posts: number; avgViews: number | null; engagementRate: number | null }>;
  };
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
      ...(v.cross_comparison?.borrow ? [borrowReview(v.cross_comparison.borrow, v.cross_comparison.handoff_results)] : []),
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

/* ---------- 機能A: 構成分析・横断比較（モック） ---------- */

function guessRole(para: string, i: number, last: boolean): { role: string; device: string } {
  if (i === 0) return { role: "フック", device: /？|\?/.test(para) ? "問いかけで「自分のことだ」と思わせて止める" : "意外な言い切りで手を止めさせる" };
  if (last && /(LINE|プロフィール|フォロー|保存|コメント|返信|教えて)/.test(para)) return { role: "行動案内", device: "最後に1つだけ、次にしてほしい行動を示す" };
  if (/(だけ|でいい|でOK|1分|30秒|5分|まずは)/.test(para)) return { role: "ハードル下げ", device: "小さく始められると伝えて、行動の重さを下げる" };
  if (/[①②③]|^\s*[0-9]+[.．)]/m.test(para)) return { role: "具体策・価値", device: "番号つきの手順で、すぐ真似できる形にする" };
  if (/(よね|ませんか|ありませんか|つい|わかります)/.test(para)) return { role: "共感", device: "読者の本音を代わりに言って、続きを読ませる" };
  return { role: "具体策・価値", device: "理由や具体例で、フックの答えを回収する" };
}

function mockPostAnalysis(vars: Vars) {
  const post = str(vars.post);
  const account = str(vars.account);
  const paras = post.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean);
  const structure = paras.slice(0, 6).map((p, i, a) => ({ step: i + 1, ...guessRole(p, i, i === a.length - 1), text_excerpt: short(p, 30) }));
  const ctaLine = [...paras].reverse().find((p) => /(LINE|プロフィール|フォロー|保存|リンク)/.test(p));
  const line = /LINE/.test(post + account);
  const offerMatch = (post + "\n" + account).match(/(無料[^\n。]{0,20}|[^\n。]{0,20}プレゼント)/);
  const likes = Number(vars.likes ?? 0) || 0;
  const replies = Number(vars.replies ?? 0) || 0;
  return {
    hook: paras[0] ?? "",
    structure,
    funnel: {
      placement: ctaLine ? (/プロフィール/.test(ctaLine) ? "投稿の最後とプロフィール文" : "投稿の最後") : /(LINE|http)/.test(account) ? "プロフィール文" : "不明",
      cta: ctaLine ? short(ctaLine, 40) : "不明",
      link_target: line ? "公式LINE" : "不明",
      offer: offerMatch ? short(offerMatch[0].trim(), 30) : "不明",
    },
    insight_draft: {
      fact: `いいね${likes}・返信${replies}。${replies > likes / 10 ? "返信が多めで、会話が生まれている" : "いいねが中心で、保存・共感型の反応"}`,
      reason: `1行目「${short(paras[0] ?? "", 20)}」で読者の状況を言い当て、${structure.some((s) => s.role === "ハードル下げ") ? "すぐできる小さな行動まで落としている" : "本文で答えを回収している"}ため`,
      if_me: `フックの型は借り、切り口は自分の発信（${short(str(vars.concept_profile).match(/【ターゲット（誰に）】\n(.+)/)?.[1] ?? "自分の読者", 20)}）に合わせて変える`,
    },
    pattern: mockClassify(post),
  };
}

interface MockAnalysisRow {
  account: string;
  followers: number | null;
  post_url: string;
  likes: number | null;
  replies: number | null;
  hook: string;
  pattern: string | null;
  funnel?: { link_target?: string };
  structure?: { role: string }[];
}

function mockComparison(vars: Vars) {
  let rows: MockAnalysisRow[] = [];
  try {
    rows = JSON.parse(str(vars.analyses_json, "[]")) as MockAnalysisRow[];
  } catch {
    rows = [];
  }
  const ev = (r: MockAnalysisRow) => `${r.account} ${r.post_url}`;
  // フォロワー数あたりの反応で並べる（フォロワー数の差を考える）
  const score = (r: MockAnalysisRow) => ((r.likes ?? 0) + (r.replies ?? 0) * 3) / Math.max(100, r.followers ?? 1000);
  const sorted = [...rows].sort((a, b) => score(b) - score(a));
  const top = sorted.slice(0, 3);
  const low = sorted.slice(-2);
  const withQuestion = rows.filter((r) => /？|\?/.test(r.hook));
  const withLine = rows.filter((r) => /LINE/.test(r.funnel?.link_target ?? ""));
  return {
    common: [
      { point: "1行目で読者の状況を言い当て、「自分のことだ」と思わせている", evidence: top.map(ev) },
      ...(withLine.length ? [{ point: "最後の行動案内は公式LINEへの1つだけに絞っている", evidence: withLine.slice(0, 3).map(ev) }] : []),
    ],
    differences: [
      {
        point: "フォロワー数のわりに反応が多い投稿は、フックの後に「共感」を挟んでいる。少ない投稿は、すぐ手順に入っている",
        evidence: [...top.slice(0, 1), ...low.slice(-1)].map(ev),
      },
    ],
    borrow: {
      pattern: withQuestion.length ? "問いかけのフック → 共感 → 小さな解決策 → 行動案内" : "意外な言い切りのフック → 具体策 → ハードル下げ → 行動案内",
      reason: "自分のコンセプトの読者は忙しい人が多く、短く答えやすい入り口が合うため（モックの見立て）",
      evidence: (withQuestion.length ? withQuestion : top).slice(0, 2).map(ev),
    },
    gaps: [{ point: "実績や肩書を本文に書いて、説得力を上げている投稿がない", evidence: rows.slice(0, 3).map(ev) }],
  };
}

function mockReplySummary(vars: Vars) {
  const lines = String(vars.replies ?? "").split("\n").map((l) => l.replace(/^\d+\.\s*/, "")).filter(Boolean);
  const q = lines.filter((l) => /[?？]/.test(l));
  const thanks = lines.filter((l) => !/[?？]/.test(l) && /(やってみ|保存|ありがと|教えます|できそう)/.test(l));
  const rest = lines.filter((l) => !q.includes(l) && !thanks.includes(l));
  const themes = [
    { theme: "やり方についての質問", items: q },
    { theme: "やってみた・保存した", items: thanks },
    { theme: "共感（自分もそう）", items: rest },
  ].filter((t) => t.items.length);
  return {
    summary: `（モック）返信${lines.length}件のうち、質問が${q.length}件、やってみた・保存の声が${thanks.length}件でした。`,
    themes: themes.map((t) => ({ theme: t.theme, count: t.items.length, examples: [...new Set(t.items)].slice(0, 2) })),
    questions: [...new Set(q)].slice(0, 3),
    next_post_ideas: ["ストレッチは朝と夜どちらがいいか、目的別に答える投稿", "座ったままできる肩のストレッチ3つ"],
  };
}

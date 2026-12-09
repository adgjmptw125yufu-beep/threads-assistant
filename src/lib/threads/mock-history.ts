import type { PostInsights } from "./types";

/**
 * モック用の「過去の投稿」。分析画面を確かめられるよう、パターン・時間帯で反応に差をつけてある。
 * 数字は決まった計算で出す（乱数を使わない）ので、テストで結果を固定できる。
 */
export interface MockHistoryPost {
  id: string;
  text: string;
  postedAt: Date;
  /** モックのデータを作るときに使った「正解」のパターン（分類のテスト用） */
  truePattern: "hook" | "empathy" | "question" | "howto" | "story";
  mediaType: string;
}

const TEXTS: Record<MockHistoryPost["truePattern"], string[]> = {
  hook: [
    "肩こりの原因、実は「肩」じゃありません\n\n多くの人は肩をもみますが、原因は座ったときの骨盤の傾きです。\n\nこういう小さなコツを毎日発信しています。フォローしておいてください。",
    "ストレッチは1日1回より、30秒を3回のほうが効きます\n\n長くやるより、こまめに戻すほうが体は覚えます。\n\n明日もコツを書きます。フォローして待っていてください。",
    "整体師が「マッサージに行かない」理由\n\nもんだ直後は楽でも、座り方が同じなら3日で戻るからです。\n\n毎日1つずつコツを出しています。フォローしてくださいね。",
    "スマホの持ち方で、首の重さは5倍変わります\n\n目の高さに上げるだけで、首にかかる負担はぐっと減ります。\n\nこういう話を毎日しています。フォローしておいてください。",
    "肩こりに一番効くのは、ストレッチではありません\n\n答えは「同じ姿勢を30分以上続けないこと」。\n\nほかのコツも毎日出しています。フォローしてください。",
  ],
  empathy: [
    "夕方になると肩がガチガチ、ありますよね\n\n朝は平気だったのに、気づけば肩が耳に近づいている。\n自分の姿勢のせいだとわかっていても、仕事中は直せない。\n\n同じように感じている方、よかったら返信で教えてください。",
    "ストレッチを続けられない自分を責めていませんか？\n\n三日坊主になるのは、あなたの意志が弱いからではありません。\n忙しい毎日の中で、後回しになるのは当たり前です。\n\nわかる、という方は返信で教えてください。",
    "肩がつらいのに「大丈夫」と言ってしまう日\n\n周りも忙しそうだから、休みたいと言い出せない。\nそんな日が続くと、体も心も固まっていきます。\n\n同じ方、返信でひと言もらえるとうれしいです。",
    "夜、湯船につかった瞬間に「あ、疲れてたんだ」と気づくこと\n\n一日中がんばっていた体は、ちゃんと疲れています。\n\nあなたはどうですか？返信で教えてください。",
  ],
  question: [
    "ストレッチするなら、朝派？夜派？\n\n朝は体が固くて、夜は疲れて忘れがち。\nどちらにも良さがあります。\n\nあなたはどっちですか？コメントで教えてください。",
    "仕事中、何分おきに立ち上がっていますか？\n\n30分ごとに立つだけで、肩の重さはかなり変わります。\n\nあなたの「何分おき」を返信で教えてください。",
    "肩こりと腰痛、つらいのはどっち？\n\nどちらも座り方が関係していることが多いです。\n\nあなたはどっちですか？返信で教えてください。",
    "枕、何年使っていますか？\n\n合わない枕は、朝の首の重さにつながります。\n\nあなたの枕の年数、返信で教えてください。",
  ],
  howto: [
    "昼休み5分でできる肩こりリセット3つ\n\n① 肩をすくめて、ストンと落とす×5回\n② 両手を組んで、背中を丸めて10秒\n③ 胸を開いて、深呼吸を3回\n\nあとで見返せるように、保存しておいてくださいね。",
    "デスクで肩をこらせない座り方3ステップ\n\n① 椅子に深く座り、骨盤を立てる\n② 画面の上端を目の高さに合わせる\n③ ひじを90度にして、キーボードを近づける\n\n保存して、明日の朝に試してみてください。",
    "寝る前1分の首ほぐし\n\n① あおむけでタオルを首の下に入れる\n② ゆっくり左右に5回転がす\n③ 最後に深呼吸を2回\n\n保存しておくと、寝る前に思い出せます。",
    "スマホ首を防ぐ3つの習慣\n\n① スマホは目の高さで持つ\n② 15分ごとに顔を上げて遠くを見る\n③ 寝転んで見ない\n\n保存して、家族にもシェアしてください。",
    "肩こりに効く「ながら」ストレッチ4つ\n\n① 信号待ちで肩回し\n② エレベーターでつま先立ち\n③ 電話中に胸を開く\n④ 歯みがき中にスクワット\n\n保存しておいてくださいね。",
  ],
  story: [
    "以前のわたしは、毎日頭痛薬を飲んでいました\n\n会社員時代、肩こりからくる頭痛がひどかったんです。\nきっかけは、整体の先生に座り方を指摘されたこと。\n今は薬なしで過ごせる日が増えました。\n\nくわしい経緯はプロフィールにまとめています。",
    "整体師になる前、わたしもデスクワークで体を壊しました\n\n1日10時間パソコンに向かい、肩も腰も限界でした。\nある日、体の使い方を学んで、少しずつ変わりました。\n今はそれを伝える仕事をしています。\n\nプロフィールに、そのときの話を書いています。",
    "3年前、ぎっくり腰で1週間動けなくなりました\n\n無理をしていた自分に、そのときやっと気づきました。\nそこから毎日5分の体のケアを始めました。\n今は同じ失敗をしないよう伝えています。\n\nくわしくはプロフィールから見られます。",
  ],
};

const ORDER: MockHistoryPost["truePattern"][] = ["howto", "empathy", "hook", "question", "story", "howto", "empathy", "hook"];
/** 投稿した時刻（時）。夜の投稿ほど反応が良くなるようにしてある */
const HOURS = [7, 12, 21, 19, 8, 22, 12, 20];
export const MOCK_HISTORY_COUNT = 48;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

export function buildMockHistory(anchor: number): MockHistoryPost[] {
  const out: MockHistoryPost[] = [];
  const used: Record<string, number> = {};
  for (let i = 0; i < MOCK_HISTORY_COUNT; i++) {
    const p = ORDER[i % ORDER.length];
    const texts = TEXTS[p];
    const k = (used[p] = (used[p] ?? -1) + 1);
    // 約1.25日おき、60日前から
    const day = Math.floor(60 - i * 1.25);
    const base = new Date(anchor - day * 86_400_000);
    base.setUTCHours(HOURS[i % HOURS.length] - 9, (i * 7) % 60, 0, 0); // JST の時刻
    out.push({ id: `h${1000 + i}`, text: texts[k % texts.length], postedAt: base, truePattern: p, mediaType: "TEXT_POST" });
  }
  return out.sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
}

/** 投稿の反応（公開からの経過時間で伸び、7日でほぼ頭打ち） */
export function mockInsightsFor(id: string, text: string, postedAt: Date, now: number, pattern?: MockHistoryPost["truePattern"]): PostInsights {
  const ageH = Math.max(0, (now - postedAt.getTime()) / 3_600_000);
  const growth = Math.min(1, 0.15 + 0.85 * (1 - Math.exp(-ageH / 30)));
  const r = hash(id);
  const jstHour = (postedAt.getUTCHours() + 9) % 24;
  const timeBoost = jstHour >= 19 || jstHour <= 1 ? 1.4 : jstHour >= 11 && jstHour <= 13 ? 1.1 : 0.8;
  const p = pattern ?? "howto";
  const baseViews = { hook: 2600, empathy: 1500, question: 1300, howto: 1900, story: 1700 }[p];
  const views = Math.round(baseViews * (0.6 + r * 0.8) * timeBoost * growth);
  const likeRate = { hook: 0.035, empathy: 0.05, question: 0.03, howto: 0.045, story: 0.06 }[p] * timeBoost;
  const replyRate = { hook: 0.004, empathy: 0.018, question: 0.03, howto: 0.005, story: 0.008 }[p];
  const spread = { hook: 0.006, empathy: 0.003, question: 0.002, howto: 0.016, story: 0.004 }[p];
  const short = text.length < 20 ? 0.5 : 1;
  return {
    views,
    likes: Math.round(views * likeRate * short),
    replies: Math.round(views * replyRate),
    reposts: Math.round(views * spread * 0.6),
    quotes: Math.round(views * spread * 0.15),
    shares: Math.round(views * spread * 0.4),
  };
}

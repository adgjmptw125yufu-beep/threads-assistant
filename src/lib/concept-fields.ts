/**
 * アカウント設計（投稿コンセプト）の12項目。
 * 画面・AIに渡す文・表からの貼り付けの読み取りで、同じ定義を使う。ブラウザでも動く（DBやzodに依存しない）。
 */
export type ConceptKey =
  | "accountName"
  | "bio"
  | "character"
  | "goal"
  | "target"
  | "pains"
  | "what"
  | "emotionalValue"
  | "tone"
  | "usp"
  | "funnel"
  | "avoid";

export interface ConceptField {
  key: ConceptKey;
  label: string;
  required: boolean;
  max: number;
  hint: string;
  placeholder: string;
  /** 表の項目名と照らし合わせる */
  match: RegExp;
}

export const CONCEPT_FIELDS: readonly ConceptField[] = [
  {
    key: "accountName",
    label: "アカウント名",
    required: false,
    max: 200,
    hint: "「何の人か」「誰の味方か」が3秒で伝わる名前にします。",
    placeholder: "例: さくら院長｜「座り方」から見直す整体",
    match: /^アカウント名/,
  },
  {
    key: "bio",
    label: "プロフィール文",
    required: false,
    max: 1000,
    hint: "①誰へ ②フォローすると何が得られるか ③なぜ私か ④次の行動（CTA）の順に、150文字までが目安。ほかの項目を埋めたあとに仕上げます。",
    placeholder: "例:\n夕方、肩が重くなるデスクワーカーへ\n毎日お昼に、デスクでできる30秒ストレッチ\n元・会社員の院長です\n1分チェックはLINEで無料↓",
    match: /^プロフィール文/,
  },
  {
    key: "character",
    label: "キャラクター設定",
    required: false,
    max: 4000,
    hint: "投稿する「中の人」を、過去 → きっかけ → 現在の順で書きます。読む人の半歩先にいる先輩が理想です。",
    placeholder: "例:\n【過去】会社員時代、デスクワークで肩こりに悩んでいた\n【きっかけ】整体で「座り方のクセ」を指摘された\n【現在】同じ悩みの会社員を支える院長",
    match: /^キャラクター/,
  },
  {
    key: "goal",
    label: "最終ゴール（KGI）",
    required: false,
    max: 500,
    hint: "いつまでに・何を・いくつ。フォロワー数ではなく、予約や申し込みなどの目的で書きます。投稿の文には出ません。",
    placeholder: "例: 半年後までに、Threads経由の初回予約を月8件",
    match: /^最終ゴール|KGI/,
  },
  {
    key: "target",
    label: "ターゲット（誰に）",
    required: true,
    max: 4000,
    hint: "顔が浮かぶ1人にしぼります。①どんな人 ②どんな1日 ③悩みの場面 ④理想の姿 ⑤動けない理由",
    placeholder: "例: 34歳、1日8時間パソコンに向かう経理職。夕方になると肩が重く、「もう体質だから」とあきらめかけている",
    match: /^ターゲット\s*[（(]誰/,
  },
  {
    key: "pains",
    label: "悩み・課題",
    required: false,
    max: 4000,
    hint: "「肩こりがつらい」のような単語ではなく、いつ・何をしていて・どう感じたかの場面で、3つ以上書きます。",
    placeholder: "例:\n・夕方4時、肩が重くなって「今日も残業か…」と沈む\n・週末は昼まで寝てしまい、友だちとのランチを断った",
    match: /^ターゲットの悩み|^悩み/,
  },
  {
    key: "what",
    label: "提供価値① 機能的価値",
    required: true,
    max: 3000,
    hint: "フォローしただけの人にも、投稿で届くもの。投稿のテーマの柱になります。",
    placeholder: "例:\n・デスクでできる30秒ストレッチが毎日届く\n・つらくなる「座り方のクセ」が1つずつわかる",
    match: /機能的価値/,
  },
  {
    key: "emotionalValue",
    label: "提供価値② 情緒的価値",
    required: false,
    max: 3000,
    hint: "悩みの裏返し。どんな気持ちで、どんな毎日を過ごせるようになるかを、生活の場面で書きます。",
    placeholder: "例: 土曜の朝から身軽に起きて、友だちとのランチに出かけられる",
    match: /情緒的価値/,
  },
  {
    key: "tone",
    label: "トンマナ（どんな文体で）",
    required: true,
    max: 2000,
    hint: "①一人称 ②語尾 ③距離感 ④専門用語の扱い ⑤絵文字・記号の使い方",
    placeholder: "例:\n①私 ②です・ます調 ③やさしい先輩\n④使わない ⑤1投稿に1つまで",
    match: /^トンマナ|^口調/,
  },
  {
    key: "usp",
    label: "競合との差別化ポイント",
    required: false,
    max: 3000,
    hint: "ターゲット × ベネフィット × キャラクター × 切り口 の掛け算で書き、最後に一言でまとめます。",
    placeholder: "例: 夕方に肩が重くなる会社員へ。元会社員の院長が「座り方」から見直す",
    match: /差別化/,
  },
  {
    key: "funnel",
    label: "導線先",
    required: false,
    max: 2000,
    hint: "置き場所・CTA（実際に書く一言）・リンク先・オファー（そこで受け取れるもの）",
    placeholder: "例:\n置き場所：プロフィール文と固定投稿\nCTA：1分チェックは、LINEで無料でどうぞ↓\nリンク先：公式LINE\nオファー：1分チェック（無料）→ 初回の施術",
    match: /^導線/,
  },
  {
    key: "avoid",
    label: "発信しないこと",
    required: false,
    max: 3000,
    hint: "テーマの外の話、効果の約束やあおり、ほかの人への批判、専門の外の話など。AIがこの内容を避けて書きます。",
    placeholder: "例:\n・「必ず良くなる」など、効果を言い切る表現\n・ほかのお店の批判",
    match: /^発信しない/,
  },
];

export const CONCEPT_COUNT = CONCEPT_FIELDS.length;

export function countFilled(c: Partial<Record<ConceptKey, string | null>>): number {
  return CONCEPT_FIELDS.filter((f) => c[f.key]?.trim()).length;
}

/** 表計算ソフトからコピーした文字（タブ区切り。改行を含むマスは "…" で囲まれる）を行と列に分ける */
export function parseTsv(raw: string): string[][] {
  const text = raw.replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === "\t") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.map((r) => r.map((v) => v.trim()));
}

export const SAMPLE_POSTS_MAX = 12000;

/** お手本の投稿を「---」の行で1件ずつに分ける */
export function splitSamplePosts(text: string | null | undefined): string[] {
  return (text ?? "").replace(/\r\n?/g, "\n").split(/^\s*-{3,}\s*$/m).map((s) => s.trim()).filter(Boolean);
}

/** 表からコピーした複数のマスなら、1行（1件）ずつ「---」で区切った文にする。ふつうの文章なら null */
export function samplePostsFromCells(raw: string): string | null {
  // 改行を含むマスは引用符で囲まれ、横に並んだマスはタブで区切られる
  if (!/(^|[\n\t])"/.test(raw) && !raw.includes("\t")) return null;
  const posts = parseTsv(raw).map((r) => r.filter(Boolean).join("\n")).filter(Boolean);
  return posts.length > 1 ? posts.join("\n---\n") : null;
}

export type ConceptPaste = { ok: true; values: Partial<Record<ConceptKey | "offer", string>>; count: number } | { ok: false; error: string };

/**
 * コンセプト設計シートからの貼り付けを読み取る。
 * - 項目名の列を含む範囲: 項目名で照合する。記入欄が複数あるときは、一番埋まっている列（同数なら右＝新しいほう）
 * - 記入欄だけの12マス: 上から順に 1〜12 とみなす
 */
export function parseConceptPaste(raw: string): ConceptPaste {
  const rows = parseTsv(raw);
  const values: Partial<Record<ConceptKey | "offer", string>> = {};

  const labeled = rows.flatMap((r) => {
    const at = r.length > 1 && /^(\d{1,2})?$/.test(r[0]) ? 1 : 0;
    const field = r.length > at + 1 ? CONCEPT_FIELDS.find((f) => f.match.test(r[at])) : undefined;
    return field ? [{ field, cells: r.slice(at + 1) }] : [];
  });

  if (labeled.length >= 3) {
    const width = Math.max(...labeled.map((l) => l.cells.length));
    let best = 0;
    let bestCount = -1;
    for (let col = 0; col < width; col++) {
      const n = labeled.filter((l) => l.cells[col]).length;
      if (n >= bestCount) [best, bestCount] = [col, n];
    }
    for (const l of labeled) if (l.cells[best]) values[l.field.key] = l.cells[best];
  } else {
    if (rows.length !== CONCEPT_COUNT || rows.some((r) => r.filter(Boolean).length > 1)) {
      return {
        ok: false,
        error: "読み取れませんでした。シートの「アカウント名」から「発信しないこと」までの記入欄12マスを、まとめて選んでコピーしてください。",
      };
    }
    rows.forEach((r, i) => {
      const v = r.find(Boolean);
      if (v) values[CONCEPT_FIELDS[i].key] = v;
    });
  }

  const count = Object.keys(values).length;
  if (!count) return { ok: false, error: "記入欄が空でした。書き込んである列を選んでコピーしてください。" };
  const offer = values.funnel?.match(/オファー\s*[：:]\s*(.+)/)?.[1]?.trim();
  if (offer) values.offer = offer.slice(0, 500);
  return { ok: true, values, count };
}

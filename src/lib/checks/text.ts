/**
 * Threads の文字数ルールに合わせたテキスト処理（ブラウザとサーバーの両方で使う）。
 *
 * 公式: テキスト投稿は500文字まで。ただし「絵文字は UTF-8 のバイト数で数える」。
 * そのため、絵文字（を含む書記素）は UTF-8 バイト数、それ以外は1文字＝1として数える。
 */
export const THREADS_TEXT_LIMIT = 500;

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("ja", { granularity: "grapheme" }) : null;

export function graphemes(text: string): string[] {
  if (segmenter) return Array.from(segmenter.segment(text), (s) => s.segment);
  return Array.from(text);
}

const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣|️/u;

function utf8Bytes(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** Threads の上限判定用の長さ */
export function threadsLength(text: string): number {
  let n = 0;
  for (const g of graphemes(text)) n += EMOJI_RE.test(g) ? utf8Bytes(g) : 1;
  return n;
}

/** 見た目の文字数（書記素の数） */
export function visibleLength(text: string): number {
  return graphemes(text).length;
}

/** 本文の1行目（フック） */
export function firstLine(text: string): string {
  return (text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? "").trim();
}

/** 上限の長さまでで切った先頭部分（書記素単位） */
function takeWithin(text: string, limit: number): string {
  let n = 0;
  let out = "";
  for (const g of graphemes(text)) {
    const w = EMOJI_RE.test(g) ? utf8Bytes(g) : 1;
    if (n + w > limit) break;
    n += w;
    out += g;
  }
  return out;
}

/**
 * 500文字を超えるテキストを、読みやすい区切り（段落 → 文 → 強制）で複数の投稿に分ける。
 * 各パートは limit 以内になる。
 */
export function splitForThreads(text: string, limit = THREADS_TEXT_LIMIT): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (threadsLength(clean) <= limit) return [clean];

  // 段落 → 文 の順に、意味のまとまりで切る
  const units: string[] = [];
  for (const para of clean.split(/\n{2,}/)) {
    if (threadsLength(para) <= limit) {
      units.push(para);
      continue;
    }
    const sentences = para.match(/[^。！？!?\n]+[。！？!?]*\n?|\n/g) ?? [para];
    for (const s of sentences) {
      let rest = s;
      while (threadsLength(rest) > limit) {
        const head = takeWithin(rest, limit);
        units.push(head);
        rest = rest.slice(head.length);
      }
      if (rest) units.push(rest);
    }
  }

  const parts: string[] = [];
  let cur = "";
  for (const u of units) {
    const sep = cur && !cur.endsWith("\n") ? "\n\n" : "";
    const candidate = cur ? cur + sep + u : u;
    if (threadsLength(candidate.trim()) <= limit) {
      cur = candidate;
    } else {
      if (cur.trim()) parts.push(cur.trim());
      cur = u;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

/**
 * 本文と続きをまとめ直し、すべてのパートを上限以内にする。
 * 本文が長すぎる場合、はみ出した分を続きの先頭に回す。
 */
export function normalizeParts(body: string, continuation: string[], limit = THREADS_TEXT_LIMIT): { body: string; continuation: string[] } {
  const bodyParts = splitForThreads(body, limit);
  const rest = continuation.flatMap((c) => splitForThreads(c, limit));
  return { body: bodyParts[0] ?? "", continuation: [...bodyParts.slice(1), ...rest] };
}

/** 本文に含まれるユニークなURLの数 */
export function countUniqueLinks(text: string): number {
  const urls = text.match(/https?:\/\/[^\s　、。「」（）()<>]+|www\.[^\s　、。「」（）()<>]+/gi) ?? [];
  return new Set(urls.map((u) => u.replace(/^https?:\/\//i, "").replace(/\/$/, "").toLowerCase())).size;
}

/** 文字2-gramの Dice 係数（0〜1）。フックの似すぎ判定に使う */
export function similarity(a: string, b: string): number {
  const norm = (s: string) => s.replace(/[\s　、。,.!?！？「」『』（）()…・ー〜~]/g, "").toLowerCase();
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    const chars = Array.from(s);
    if (chars.length === 1) m.set(s, 1);
    for (let i = 0; i < chars.length - 1; i++) {
      const k = chars[i] + chars[i + 1];
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const ga = grams(x);
  const gb = grams(y);
  let inter = 0;
  let total = 0;
  for (const [, v] of ga) total += v;
  for (const [, v] of gb) total += v;
  for (const [k, v] of ga) inter += Math.min(v, gb.get(k) ?? 0);
  return (2 * inter) / total;
}

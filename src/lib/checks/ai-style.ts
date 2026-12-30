/**
 * 「AIっぽい」言い回しを探す。機械で言えるのは目安だけなので、予約は止めない（warn まで）。
 * 書き方のルールは prompts/natural-writing.md。
 */
const STOCK: RegExp[] = [
  /(大切|大事|重要)なのは/,
  /ポイントは/,
  /だからこそ/,
  /そんな(あなた|方|人)(に|へ)/,
  /いかがでしょうか/,
  /ではないでしょうか/,
  /小さな一歩|(一歩|1歩)を?踏み出/,
  /寄り添/,
  /自分らし(く|い|さ)/,
  /心が(ふっと|少し)?軽く/,
  /背中を(そっと)?押/,
  /(への|の|が)(鍵|カギ)(です|は|を|に|となる|になる)/,
  /魔法の/,
  /と言っても過言/,
  /気づかせてくれ/,
];
const CONTRAST = /(ではなく|じゃなく|でなく)(て|、|，)?/g;
const SYMBOL_BULLET = /^\s*(✅|☑️?|📌|💡|👉|✔️?|🔹|🔸)/gmu;

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

export function findAiStyle(text: string): string[] {
  const hits: string[] = [];
  for (const re of STOCK) {
    const m = text.match(re);
    if (m) hits.push(`「${m[0]}」`);
  }
  if (count(text, CONTRAST) >= 2) hits.push("「AではなくB」の対比が2回以上");
  if (count(text, /(実は|じつは)/g) >= 2) hits.push("「実は」が2回以上");
  if (/——|――|—/.test(text)) hits.push("「——」の記号");
  if (/\*\*[^*]+\*\*/.test(text)) hits.push("太字の記号（**）");
  if (count(text, SYMBOL_BULLET) >= 2) hits.push("絵文字を並べた箇条書き");

  const endings = text
    .split(/[。！!？?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6)
    .map((s) => s.slice(-3));
  const repeated = endings.find((e, i) => i >= 2 && e === endings[i - 1] && e === endings[i - 2]);
  if (repeated) hits.push(`語尾「${repeated}」が3回続く`);
  return hits;
}

import { getPattern, type CtaStrength, type CtaType, type PatternKey } from "@/lib/patterns";
import { findAiStyle } from "./ai-style";
import { countUniqueLinks, firstLine, similarity, THREADS_TEXT_LIMIT, threadsLength, visibleLength } from "./text";

/**
 * 投稿前の自動チェック（仕様 6.2-4）。純粋関数なので、編集画面ではブラウザでもその場で動かす。
 * fail が1つでもあると承認・予約はできない。warn は確認を促すだけ。
 */
export type CheckStatus = "pass" | "warn" | "fail";

export interface CheckResult {
  id: "length" | "hook" | "emphasis" | "cta" | "ng_words" | "exaggeration" | "medical" | "similar_hook" | "links" | "ai_style";
  label: string;
  status: CheckStatus;
  message: string;
}

export interface DraftForCheck {
  pattern: PatternKey;
  body: string;
  continuation: string[];
  ctaType: string;
  ctaStrength: string;
  ctaText: string;
}

/** 案件への直接誘導の投稿か（1週間分のプランで作る） */
export function isOfferDraft(d: Pick<DraftForCheck, "ctaType">): boolean {
  return d.ctaType === "offer";
}

export interface CheckContext {
  ngWords: string[];
  /** 過去の自分の投稿のフック（1行目） */
  recentHooks: string[];
}

export const HOOK_IDEAL_MAX = 32;
export const HOOK_HARD_MAX = 45;
export const SIMILAR_FAIL = 0.75;
export const SIMILAR_WARN = 0.55;

/** 誇大表現。強いものは fail、弱いものは warn */
const EXAGGERATION_FAIL = [/絶対(に)?/, /必ず/, /100\s*[%％]/, /確実に/, /誰でも(簡単に)?/, /一瞬で/, /奇跡/, /永久に/, /二度と.{0,6}(ない|しない|ません)/, /〜?だけで痩せ/, /飲むだけ|塗るだけ|貼るだけ/];
const EXAGGERATION_WARN = [/劇的/, /最強/, /完全に/, /すぐに/, /たった\d+(日|分|秒)/, /簡単に/, /最高の/, /No\.?1|ナンバーワン/i];

/** 医療・健康の効果の断定 */
const MEDICAL_CLAIMS = [
  /治(る|ります|せます|します|った)/,
  /完治/,
  /治療(でき|します)/,
  /(病気|症状|痛み|肩こり|腰痛|頭痛|不眠|便秘|冷え性?|むくみ).{0,8}(消え(る|ます)|なくな(る|ります)|解消(する|します|できます))/,
  /(痩せ|やせ)(ます|られます)(?![かよ]ね|か)/,
  /(効く|効きます|効果があります|効果が出ます)/,
  /予防(でき(る|ます)|します)/,
  /(血圧|血糖値|コレステロール).{0,6}(下が|改善)/,
];

function findMatches(text: string, patterns: RegExp[]): string[] {
  const hits = new Set<string>();
  for (const re of patterns) {
    const m = text.match(re);
    if (m) hits.add(m[0]);
  }
  return [...hits];
}

/** 太くする要素の手がかり（ヒューリスティック） */
function emphasisSignals(pattern: PatternKey, text: string, hook: string): { ok: boolean; note: string } {
  const count = (res: RegExp[]) => res.filter((re) => re.test(text)).length;
  switch (pattern) {
    case "hook": {
      const strongHook = /[？?]|\d|実は|じつは|やめ|逆に|間違い|知らない|だけ|ない/.test(hook) && visibleLength(hook) <= HOOK_IDEAL_MAX;
      return { ok: strongHook, note: strongHook ? "1行目に意外性・具体性があります" : "1行目に意外性（数字・逆説・問いかけなど）を入れると、フックが太くなります" };
    }
    case "empathy": {
      const n = count([/「[^」]+」/, /(ですよね|ますよね|よね。|わかります|分かります)/, /(つい|なんとなく|気づけば|ついつい)/, /(ありませんか|ないですか|しまう)/, /(本当は|正直|本音)/]);
      return { ok: n >= 2, note: n >= 2 ? "場面と本音の言葉が中心になっています" : "読者の場面や本音（「…」のような心の声）をもっと書くと、共感が太くなります" };
    }
    case "question": {
      const tail = text.split(/\n/).slice(-4).join("\n");
      const ok = /[？?]/.test(tail) && /(教えて|コメント|返信|どっち|どれ|ありますか|ですか|ますか)/.test(tail);
      return { ok, note: ok ? "最後に答えやすい問いがあります" : "最後に、一言で答えられる問い（例: AとBどっち？）を置くと会話が始まりやすくなります" };
    }
    case "howto": {
      const steps = (text.match(/^\s*(①|②|③|④|⑤|\d+[.)．、]|・|-|STEP)/gm) ?? []).length;
      return { ok: steps >= 2, note: steps >= 2 ? `手順が${steps}つあり、真似しやすい形です` : "手順を①②③や箇条書きにすると、明日から真似できる価値が太くなります" };
    }
    case "story": {
      const n = count([/(以前|昔|当時|前は|かつて|\d+年前|若い頃)/, /(きっかけ|ある日|転機|気づいた|出会)/, /(今は|いまは|現在|今では|今日)/]);
      return { ok: n >= 2, note: n >= 2 ? "過去 → きっかけ → 現在の流れがあります" : "「以前は… → きっかけ → 今は…」の流れを入れると、人が見える体験談になります" };
    }
  }
}

/** AIっぽい言い回し。目安なので予約は止めない。1つだけなら知らせるだけ */
export function aiStyleCheck(allText: string): CheckResult {
  const hits = findAiStyle(allText);
  return {
    id: "ai_style",
    label: "AIっぽい言い回し",
    status: hits.length >= 2 ? "warn" : "pass",
    message: !hits.length ? "見つかりません" : hits.length >= 2 ? `気になる言い方があります: ${hits.join("、")}` : `目立つほどではありません（${hits[0]}）`,
  };
}

export function runChecks(draft: DraftForCheck, ctx: CheckContext): CheckResult[] {
  const results: CheckResult[] = [];
  const allText = [draft.body, ...draft.continuation].join("\n\n");
  const hook = firstLine(draft.body);
  const pattern = getPattern(draft.pattern);

  // 1. 500文字
  const lengths = [draft.body, ...draft.continuation].map(threadsLength);
  const over = lengths.map((n, i) => ({ n, i })).filter((x) => x.n > THREADS_TEXT_LIMIT);
  results.push(
    over.length
      ? {
          id: "length",
          label: "500文字以内",
          status: "fail",
          message: `${over.map((o) => (o.i === 0 ? "本文" : `続き${o.i}`) + `（${o.n}文字）`).join("、")}が500文字を超えています。「続きに分ける」ボタンで分けられます`,
        }
      : { id: "length", label: "500文字以内", status: "pass", message: `本文 ${lengths[0]}文字${lengths.length > 1 ? ` ＋ 続き${lengths.length - 1}件` : ""}` },
  );

  // 2. フック
  const hookLen = visibleLength(hook);
  let hookStatus: CheckStatus = "pass";
  let hookMsg = `1行目 ${hookLen}文字`;
  if (!hook) {
    hookStatus = "fail";
    hookMsg = "1行目が空です";
  } else if (hookLen > HOOK_HARD_MAX) {
    hookStatus = "fail";
    hookMsg = `1行目が${hookLen}文字と長すぎます（30文字前後が目安）`;
  } else if (hookLen > HOOK_IDEAL_MAX) {
    hookStatus = "warn";
    hookMsg = `1行目が${hookLen}文字です。30文字前後で止まる強さにすると読まれやすくなります`;
  } else if (/[、,]$/.test(hook) || /^(でも|しかし|そして|だから|なので|それで)/.test(hook)) {
    hookStatus = "warn";
    hookMsg = "1行目だけで意味が通るようにしましょう（接続詞で始まる・読点で終わる）";
  }
  results.push({ id: "hook", label: "1行目で止まるか", status: hookStatus, message: hookMsg });

  // 3. 太くする要素
  const em = emphasisSignals(draft.pattern, allText, hook);
  results.push({
    id: "emphasis",
    label: `「${pattern.thick.join("・")}」が中心か`,
    status: em.ok ? "pass" : "warn",
    message: em.note,
  });

  // 4. CTA（1週間分のプランの「案件への誘導」投稿は、パターンのCTAではなく強い誘導にする）
  const ctaInText = draft.ctaText.trim() ? allText.includes(draft.ctaText.trim().slice(0, 12)) : false;
  if (isOfferDraft(draft)) {
    results.push({
      id: "cta",
      label: "案件への誘導",
      status: !draft.ctaText.trim() ? "fail" : !ctaInText ? "warn" : "pass",
      message: !draft.ctaText.trim()
        ? "誘導の文（どこから・どう申し込むか）がありません"
        : !ctaInText
          ? "誘導の文が本文・続きに入っていません"
          : "案件への誘導が入っています",
    });
  } else {
    const ctaOk = draft.ctaType === pattern.cta.type && draft.ctaStrength === pattern.cta.strength;
    results.push({
      id: "cta",
      label: "CTAの種類と強さ",
      status: !ctaOk ? "fail" : !draft.ctaText.trim() ? "warn" : !ctaInText ? "warn" : "pass",
      message: !ctaOk
        ? `${pattern.label}に合うCTAは「${pattern.cta.label}」です`
        : !draft.ctaText.trim()
          ? "CTAの文がありません"
          : !ctaInText
            ? "CTAの文が本文・続きに入っていません"
            : `「${pattern.cta.label}」に合っています`,
    });
  }

  // 5. NGワード
  const ng = ctx.ngWords.filter((w) => w && allText.includes(w));
  results.push({
    id: "ng_words",
    label: "NGワード",
    status: ng.length ? "fail" : "pass",
    message: ng.length ? `NGワードが入っています: ${ng.join("、")}` : "含まれていません",
  });

  // 6. 誇大表現
  const exFail = findMatches(allText, EXAGGERATION_FAIL);
  const exWarn = findMatches(allText, EXAGGERATION_WARN);
  results.push({
    id: "exaggeration",
    label: "誇大表現",
    status: exFail.length ? "fail" : exWarn.length ? "warn" : "pass",
    message: exFail.length
      ? `言い切りが強すぎる表現があります: ${exFail.join("、")}`
      : exWarn.length
        ? `強めの表現があります（根拠があれば可）: ${exWarn.join("、")}`
        : "見つかりません",
  });

  // 7. 医療・健康の効果の断定
  const med = findMatches(allText, MEDICAL_CLAIMS);
  results.push({
    id: "medical",
    label: "健康・効果の断定",
    status: med.length ? "fail" : "pass",
    message: med.length ? `効果を断定する表現があります: ${med.join("、")}（「〜という方が多いです」「〜しやすくなります」など）` : "見つかりません",
  });

  // 8. 過去のフックとの類似
  let best = { score: 0, hook: "" };
  for (const h of ctx.recentHooks) {
    const s = similarity(hook, h);
    if (s > best.score) best = { score: s, hook: h };
  }
  results.push({
    id: "similar_hook",
    label: "過去の投稿と似すぎていないか",
    status: best.score >= SIMILAR_FAIL ? "fail" : best.score >= SIMILAR_WARN ? "warn" : "pass",
    message:
      best.score >= SIMILAR_WARN
        ? `過去のフック「${best.hook}」と${Math.round(best.score * 100)}%似ています`
        : ctx.recentHooks.length
          ? "似ている過去のフックはありません"
          : "比べる過去の投稿がまだありません",
  });

  // 9. リンク数（公式: ユニークなリンクが6つ以上だと投稿できない）
  const links = Math.max(...[draft.body, ...draft.continuation].map(countUniqueLinks), 0);
  results.push({
    id: "links",
    label: "リンク5つ以下",
    status: links > 5 ? "fail" : "pass",
    message: links > 5 ? `1つの投稿にリンクが${links}個あります（5個まで）` : `リンク ${links}個`,
  });

  // 10. AIっぽい言い回し
  results.push(aiStyleCheck(allText));

  return results;
}

export function hasFailures(results: CheckResult[]): boolean {
  return results.some((r) => r.status === "fail");
}

export function summarize(results: CheckResult[]): { pass: number; warn: number; fail: number } {
  return {
    pass: results.filter((r) => r.status === "pass").length,
    warn: results.filter((r) => r.status === "warn").length,
    fail: results.filter((r) => r.status === "fail").length,
  };
}

export function ctaMatchesPattern(pattern: PatternKey, type: CtaType | string, strength: CtaStrength | string) {
  const p = getPattern(pattern);
  return p.cta.type === type && p.cta.strength === strength;
}

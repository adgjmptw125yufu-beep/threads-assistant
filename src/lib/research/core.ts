/**
 * 競合分析（機能A）の純粋なロジック。DBやAIに依存しないので、単体テストで確かめる。
 * - 投稿URL・アカウント名の確認
 * - 横断比較に進めるかどうかの判定（5アカウント以上・すべての分析が完了）
 * - 競合分析シートと同じ9列の表（画面・CSV・xlsx で共通）
 * - 横断比較の「根拠」の確認
 */
import { formatInTimeZone } from "date-fns-tz";
import { getPattern, type PatternKey } from "@/lib/patterns";

export const MIN_ACCOUNTS = 5;
export const MAX_ACCOUNTS = 20;
export const MAX_POSTS_PER_ACCOUNT = 10;

/* ---------- アカウント名・URL ---------- */

const USERNAME_RE = /^[A-Za-z0-9._]{1,30}$/;

/** 「@name」「https://www.threads.com/@name」などから、アカウント名だけを取り出す */
export function normalizeUsername(input: string): string | null {
  let s = input.trim();
  const fromUrl = parseThreadsUrl(s);
  if (fromUrl) s = fromUrl.username;
  s = s.replace(/^@/, "");
  return USERNAME_RE.test(s) ? s.toLowerCase() : null;
}

export function profileUrl(username: string): string {
  return `https://www.threads.com/@${username}`;
}

const THREADS_HOSTS = new Set(["threads.com", "www.threads.com", "threads.net", "www.threads.net"]);

/** Threads のプロフィールURL・投稿URLを読み取る。Threads 以外のURLは null */
export function parseThreadsUrl(input: string): { username: string; postCode: string | null } | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!THREADS_HOSTS.has(url.hostname.toLowerCase())) return null;
  const m = url.pathname.match(/^\/@([A-Za-z0-9._]{1,30})(?:\/post\/([A-Za-z0-9_-]+))?\/?$/);
  if (!m) return null;
  return { username: m[1].toLowerCase(), postCode: m[2] ?? null };
}

/** 投稿URLの確認。問題があれば、画面に出すメッセージを返す */
export function checkPostUrl(input: string, username: string): { ok: true; url: string } | { ok: false; error: string } {
  const parsed = parseThreadsUrl(input);
  if (!parsed || !parsed.postCode) {
    return { ok: false, error: "投稿URLは https://www.threads.com/@アカウント名/post/… の形で入力してください" };
  }
  if (parsed.username !== username.toLowerCase()) {
    return { ok: false, error: `@${username} の投稿URLではありません（URLのアカウント名: @${parsed.username}）` };
  }
  // 返信のURLなどについてくる余分なパラメータは落とし、同じ投稿は同じURLにそろえる
  return { ok: true, url: `https://www.threads.com/@${parsed.username}/post/${parsed.postCode}` };
}

/* ---------- 分析の完成度・進み具合 ---------- */

export interface StructureStep {
  step: number;
  role: string;
  device: string;
  text_excerpt: string;
}

export interface AnalysisLike {
  hook: string;
  structure: StructureStep[];
  funnelPlacement: string;
  funnelCta: string;
  funnelLinkTarget: string;
  funnelOffer: string;
  insightFact: string;
  insightReason: string;
  insightIfMe: string;
  whyReadToEnd: string | null;
  author: "ai" | "user";
}

/** 分析で足りない項目（空なら完成）。AIの下書きのままのものは「本人の確認」が足りない扱い */
export function missingAnalysisFields(a: AnalysisLike | null | undefined): string[] {
  if (!a) return ["分析"];
  const miss: string[] = [];
  const blank = (v: string | null | undefined) => !v || !v.trim();
  if (blank(a.hook)) miss.push("フック");
  if (!a.structure.some((s) => s.role.trim())) miss.push("投稿の構成");
  if ([a.funnelPlacement, a.funnelCta, a.funnelLinkTarget, a.funnelOffer].some(blank)) miss.push("集客導線");
  if ([a.insightFact, a.insightReason, a.insightIfMe].some(blank)) miss.push("自分の気づき");
  if (blank(a.whyReadToEnd)) miss.push("なぜ最後まで読んだか");
  if (a.author !== "user") miss.push("本人の確認");
  return miss;
}

export interface ProgressAccount {
  username: string;
  posts: { analysis: AnalysisLike | null }[];
}

export interface ResearchProgress {
  accounts: number;
  /** 参考投稿が1件以上あるアカウント */
  accountsWithPosts: number;
  posts: number;
  analyzed: number;
  canCompare: boolean;
  /** 横断比較に進めない理由（画面に出す） */
  blockers: string[];
}

export function researchProgress(accounts: ProgressAccount[]): ResearchProgress {
  const withPosts = accounts.filter((a) => a.posts.length > 0);
  const posts = accounts.flatMap((a) => a.posts);
  const analyzed = posts.filter((p) => missingAnalysisFields(p.analysis).length === 0).length;
  const blockers: string[] = [];
  if (withPosts.length < MIN_ACCOUNTS) {
    blockers.push(`参考投稿のあるアカウントが${withPosts.length}件です。あと${MIN_ACCOUNTS - withPosts.length}件追加してください（${MIN_ACCOUNTS}アカウント以上が必要です）`);
  }
  const noPosts = accounts.filter((a) => a.posts.length === 0);
  if (noPosts.length && withPosts.length >= MIN_ACCOUNTS) {
    blockers.push(`参考投稿がないアカウントがあります: ${noPosts.map((a) => `@${a.username}`).join("、")}（投稿を追加するか、アカウントを削除してください）`);
  }
  if (analyzed < posts.length) blockers.push(`分析が終わっていない投稿が${posts.length - analyzed}件あります`);
  return { accounts: accounts.length, accountsWithPosts: withPosts.length, posts: posts.length, analyzed, canCompare: blockers.length === 0, blockers };
}

/* ---------- 9列の表（参考シートと同じ列順） ---------- */

export const SHEET_COLUMNS = [
  "アカウント名",
  "アカウントURL",
  "参考投稿URL",
  "反応が取れている投稿のフック（1行目）",
  "投稿の構成（役割＋仕掛け）",
  "反応の数",
  "集客導線",
  "自分の気づき",
  "なぜ最後まで読んだか",
] as const;

const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮";
const circled = (i: number) => CIRCLED[i] ?? `(${i + 1})`;

/** 「①フック: 問いかけで自分ごとにする」のように1段ずつ書く */
export function formatStructure(steps: StructureStep[]): string {
  return steps
    .filter((s) => s.role.trim())
    .map((s, i) => `${circled(i)}${s.role.trim()}${s.device.trim() ? `: ${s.device.trim()}` : ""}`)
    .join("\n");
}

export function formatReactions(likes: number | null, replies: number | null, checkedOn: Date | null): string {
  const parts = [`いいね${likes ?? "—"}`, `返信${replies ?? "—"}`];
  const date = checkedOn ? `（${formatInTimeZone(checkedOn, "UTC", "yyyy/MM/dd")}時点）` : "";
  return `${parts.join("・")}${date}`;
}

export function formatFunnel(a: Pick<AnalysisLike, "funnelPlacement" | "funnelCta" | "funnelLinkTarget" | "funnelOffer"> & { funnelVerified: boolean }): string {
  return [
    `置き場所=${a.funnelPlacement || "—"}`,
    `CTA=${a.funnelCta || "—"}`,
    `リンク先=${a.funnelLinkTarget || "—"}`,
    `オファー=${a.funnelOffer || "—"}`,
    a.funnelVerified ? "（登録して中身を確認済み）" : "（中身は未確認）",
  ].join("\n");
}

export function formatInsight(a: Pick<AnalysisLike, "insightFact" | "insightReason" | "insightIfMe">): string {
  return [`事実=${a.insightFact || "—"}`, `理由=${a.insightReason || "—"}`, `自分なら=${a.insightIfMe || "—"}`].join("\n");
}

export interface SheetSource {
  accounts: {
    username: string;
    profileUrl: string;
    posts: {
      postUrl: string;
      text: string;
      likes: number | null;
      replies: number | null;
      countsCheckedOn: Date | null;
      analysis: (AnalysisLike & { funnelVerified: boolean }) | null;
    }[];
  }[];
}

/** 9列の行（見出しは含まない）。分析がまだの投稿は、分かる列だけ埋める */
export function buildSheetRows(src: SheetSource): string[][] {
  const rows: string[][] = [];
  for (const acc of src.accounts) {
    for (const p of acc.posts) {
      const a = p.analysis;
      const hook = a?.hook?.trim() || (p.text.split(/\r?\n/).find((l) => l.trim()) ?? "").trim();
      rows.push([
        // 「@」で始まると表計算ソフトが数式として扱うため、アカウント名は @ なしで書く
        acc.username,
        acc.profileUrl,
        p.postUrl,
        hook,
        a ? formatStructure(a.structure) : "",
        formatReactions(p.likes, p.replies, p.countsCheckedOn),
        a ? formatFunnel(a) : "",
        a ? formatInsight(a) : "",
        a?.whyReadToEnd?.trim() ?? "",
      ]);
    }
  }
  return rows;
}

/* ---------- CSV ---------- */

/**
 * 表計算ソフトで数式として実行されないよう、= + - @ タブ CR で始まるセルの先頭に ' を付ける
 * （CSVインジェクション対策。競合の投稿本文はユーザー以外が書いた文章のため）
 */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

/** Excel でも文字化けしないよう BOM 付き UTF-8、改行は CRLF */
export function toCsv(header: readonly string[], rows: string[][]): string {
  const esc = (v: string) => {
    const s = safeCell(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

/* ---------- 横断比較 ---------- */

export interface ComparisonPoint {
  point: string;
  evidence: string[];
}
export interface ComparisonContent {
  common: ComparisonPoint[];
  differences: ComparisonPoint[];
  borrow: { pattern: string; reason: string; evidence: string[] };
  gaps: ComparisonPoint[];
}

export const COMPARISON_SECTIONS = [
  { key: "common", label: "① 共通点", help: "反応が取れた投稿に共通するフック・構成・導線" },
  { key: "differences", label: "② 違い", help: "反応の差がなぜ出たか（フォロワー数の差も考えて）" },
  { key: "borrow", label: "③ 借りる型", help: "自分が使う型と、その理由" },
  { key: "gaps", label: "④ 空いているところ", help: "どのアカウントもやっていないこと" },
] as const;

export interface EvidencePost {
  username: string;
  postUrl: string;
}

/** 根拠の文字列。「@アカウント名 投稿URL」 */
export function evidenceLabel(p: EvidencePost): string {
  return `@${p.username} ${p.postUrl}`;
}

/** 根拠の文字列から、この調査の投稿を探す（URLの一致で判定） */
export function matchEvidence(evidence: string, posts: EvidencePost[]): EvidencePost | null {
  const urls = evidence.match(/https?:\/\/\S+/g) ?? [];
  for (const u of urls) {
    const clean = u.replace(/[)）、。,]+$/, "");
    const parsed = parseThreadsUrl(clean);
    if (!parsed?.postCode) continue;
    const hit = posts.find((p) => {
      const q = parseThreadsUrl(p.postUrl);
      return q?.postCode === parsed.postCode && q.username === parsed.username;
    });
    if (hit) return hit;
  }
  return null;
}

/**
 * 4項目それぞれに、この調査の投稿を根拠として1件以上付けているか（受け入れ基準）。
 * 問題があればメッセージ、なければ null。AIの出力の検証と、確定するときの確認で使う。
 */
export function validateComparison(c: ComparisonContent, posts: EvidencePost[]): string | null {
  const problems: string[] = [];
  for (const sec of COMPARISON_SECTIONS) {
    if (sec.key === "borrow") {
      if (!c.borrow.pattern.trim() || !c.borrow.reason.trim()) problems.push(`${sec.label}: 型と理由を書いてください`);
      else if (!c.borrow.evidence.some((e) => matchEvidence(e, posts))) problems.push(`${sec.label}: 根拠の投稿を1つ以上付けてください`);
      continue;
    }
    const items = c[sec.key].filter((i) => i.point.trim());
    if (!items.length) {
      problems.push(`${sec.label}: 1つ以上書いてください`);
      continue;
    }
    const bad = items.filter((i) => !i.evidence.some((e) => matchEvidence(e, posts)));
    if (bad.length) problems.push(`${sec.label}: 「${bad[0].point.slice(0, 20)}」に、根拠の投稿を付けてください`);
  }
  return problems.length ? problems.join("\n") : null;
}

/** 根拠を「この調査の投稿」だけにそろえる（存在しないURLの根拠は落とす） */
export function cleanComparison(c: ComparisonContent, posts: EvidencePost[]): ComparisonContent {
  const fix = (ev: string[]) => {
    const out: string[] = [];
    for (const e of ev) {
      const hit = matchEvidence(e, posts);
      if (hit && !out.includes(evidenceLabel(hit))) out.push(evidenceLabel(hit));
    }
    return out;
  };
  const pts = (arr: ComparisonPoint[]) => arr.filter((i) => i.point.trim()).map((i) => ({ point: i.point.trim(), evidence: fix(i.evidence) }));
  return {
    common: pts(c.common),
    differences: pts(c.differences),
    borrow: { pattern: c.borrow.pattern.trim(), reason: c.borrow.reason.trim(), evidence: fix(c.borrow.evidence) },
    gaps: pts(c.gaps),
  };
}

/** 横断比較を表にした行（xlsx の2枚目のシート用）: [項目, 内容, 根拠] */
export function comparisonRows(c: ComparisonContent): string[][] {
  const rows: string[][] = [];
  for (const sec of COMPARISON_SECTIONS) {
    if (sec.key === "borrow") {
      rows.push([sec.label, `${c.borrow.pattern}\n理由: ${c.borrow.reason}`, c.borrow.evidence.join("\n")]);
    } else {
      for (const i of c[sec.key]) rows.push([sec.label, i.point, i.evidence.join("\n")]);
    }
  }
  return rows;
}

export function patternLabel(key: string | null | undefined): string {
  try {
    return key ? getPattern(key as PatternKey).label : "";
  } catch {
    return "";
  }
}

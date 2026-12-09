import { afterAll, beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { resetMockStore } from "@/lib/threads/mock-client";
import {
  addAccount,
  addPost,
  compareAnalysisWithAi,
  comparisonOf,
  createResearch,
  draftAllAnalyses,
  draftAnalysis,
  draftComparison,
  loadResearch,
  progressOf,
  ResearchError,
  saveAnalysis,
  saveComparison,
  type AnalysisInput,
} from "@/lib/research/service";
import { researchCsv, researchXlsx } from "@/lib/research/export";
import { SHEET_COLUMNS, validateComparison } from "@/lib/research/core";
import { getHandoffContext } from "@/lib/drafts/service";
import { evidencePostsOf } from "@/lib/research/service";

async function reset() {
  await prisma.user.deleteMany();
  resetMockStore();
}
beforeEach(reset);
afterAll(async () => {
  await reset();
  await prisma.$disconnect();
});

async function setupUser(mode: "quick" | "learning" = "quick") {
  const userId = await connectAccountFromCode("mock-code");
  await prisma.user.update({ where: { id: userId }, data: { assistMode: mode } });
  await prisma.conceptProfile.create({
    data: { userId, target: "デスクワークの30代", what: "肩こり改善のセルフケア", strengths: "整体師10年", tone: "やさしく", ngWords: [] },
  });
  return userId;
}

const POST_TEXT = [
  "肩こりのストレッチ、夜だけやっていませんか？",
  "わかります、昼は忙しいですよね。",
  "① 肩を回す ② 首を傾ける ③ 腕を伸ばす",
  "1分だけでいいので、タイマーをかけてみて。",
  "昼休みのストレッチ動画は、LINEで無料でどうぞ。",
].join("\n\n");

async function addAccounts(userId: string, researchId: string, n: number) {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const accId = await addAccount(userId, researchId, {
      username: `@comp_${i}`,
      followerCount: 1000 * (i + 1),
      biography: "肩こり専門の整体師｜LINEで無料動画プレゼント",
    });
    await addPost(userId, accId, {
      postUrl: `https://www.threads.com/@comp_${i}/post/P${i}`,
      text: POST_TEXT.replace("夜だけ", `夜だけ(${i})`),
      likes: 100 + i * 50,
      replies: 10 + i,
    });
    ids.push(accId);
  }
  return ids;
}

const userAnalysis = (over: Partial<AnalysisInput> = {}): AnalysisInput => ({
  hook: "肩こりのストレッチ、夜だけやっていませんか？",
  structure: [
    { role: "フック", device: "問いかけ" },
    { role: "行動案内", device: "LINEへ" },
  ],
  funnelPlacement: "投稿の最後",
  funnelCta: "LINEで無料でどうぞ",
  funnelLinkTarget: "公式LINE",
  funnelOffer: "ストレッチ動画",
  funnelVerified: false,
  insightFact: "返信が多い",
  insightReason: "行動を言い当てた",
  insightIfMe: "座り方で真似る",
  whyReadToEnd: "図星だった",
  pattern: "question",
  ...over,
});

async function finishAllAnalyses(userId: string, researchId: string) {
  const r = await loadResearch(userId, researchId);
  for (const p of r.accounts.flatMap((a) => a.posts)) {
    const a = p.analysis!;
    await saveAnalysis(userId, p.id, {
      hook: a.hook,
      structure: a.structure as unknown as AnalysisInput["structure"],
      funnelPlacement: a.funnelPlacement,
      funnelCta: a.funnelCta,
      funnelLinkTarget: a.funnelLinkTarget,
      funnelOffer: a.funnelOffer,
      funnelVerified: true,
      insightFact: a.insightFact,
      insightReason: a.insightReason,
      insightIfMe: a.insightIfMe,
      whyReadToEnd: "自分も夜だけやっていて、続きが気になった",
      pattern: a.pattern,
    });
  }
}

describe("manual competitor research", () => {
  it("validates inputs: username, post URL owner, duplicates", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "肩こり改善の発信", keywords: ["肩こり"] });
    await expect(addAccount(userId, rid, { username: "名前" })).rejects.toThrow(ResearchError);
    const acc = await addAccount(userId, rid, { username: "https://www.threads.com/@Comp_A", followerCount: 500 });
    await expect(addAccount(userId, rid, { username: "@comp_a" })).rejects.toThrow("すでに追加");
    await expect(addPost(userId, acc, { postUrl: "https://www.threads.com/@other/post/X", text: "a", likes: 1, replies: 0 })).rejects.toThrow("@comp_a の投稿URLではありません");
    await expect(addPost(userId, acc, { postUrl: "https://example.com/@comp_a/post/X", text: "a", likes: 1, replies: 0 })).rejects.toThrow("投稿URLは");
    await addPost(userId, acc, { postUrl: "https://www.threads.net/@comp_a/post/X?xmt=1", text: "a", likes: 1, replies: 0 });
    await expect(addPost(userId, acc, { postUrl: "https://www.threads.com/@comp_a/post/X", text: "b", likes: 1, replies: 0 })).rejects.toThrow("すでに追加");
    const r = await loadResearch(userId, rid);
    expect(r.accounts[0].profileUrl).toBe("https://www.threads.com/@comp_a");
    expect(r.accounts[0].followerCountCheckedOn).not.toBeNull();
    expect(r.accounts[0].posts[0].postUrl).toBe("https://www.threads.com/@comp_a/post/X");
    expect(r.accounts[0].posts[0].countsCheckedOn).not.toBeNull();
    expect(r.accounts[0].posts[0].source).toBe("manual");
  });

  it("does not let other users see or change a research", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["k"] });
    const other = await prisma.user.create({ data: {} });
    await expect(loadResearch(other.id, rid)).rejects.toThrow(ResearchError);
    await expect(addAccount(other.id, rid, { username: "abc" })).rejects.toThrow(ResearchError);
  });

  it("blocks the cross comparison with fewer than 5 accounts", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "肩こり改善の発信", keywords: ["肩こり"] });
    await addAccounts(userId, rid, 4);
    await draftAllAnalyses(userId, rid);
    await finishAllAnalyses(userId, rid);
    const p = progressOf(await loadResearch(userId, rid));
    expect(p.analyzed).toBe(4);
    expect(p.canCompare).toBe(false);
    await expect(draftComparison(userId, rid)).rejects.toThrow("まだ横断比較に進めません");
    await expect(saveComparison(userId, rid, { common: [], differences: [], borrow: { pattern: "", reason: "", evidence: [] }, gaps: [] }, { finalize: false })).rejects.toThrow(
      "まだ横断比較に進めません",
    );
  });

  it("completes 5 accounts: AI drafts, the user's own notes, a cross comparison with evidence, and export", async () => {
    const userId = await setupUser("quick");
    const rid = await createResearch(userId, { targetDesc: "肩こり改善の発信", keywords: ["肩こり", "ストレッチ"] });
    await addAccounts(userId, rid, 5);

    // AIの下書き: 「なぜ最後まで読んだか」は書かない。本人の確認が済むまでは未完成
    expect(await draftAllAnalyses(userId, rid)).toBe(5);
    let r = await loadResearch(userId, rid);
    const a0 = r.accounts[0].posts[0].analysis!;
    expect(a0.author).toBe("ai");
    expect(a0.whyReadToEnd).toBeNull();
    expect(a0.hook).toContain("夜だけ");
    expect((a0.structure as unknown as { role: string }[]).map((s) => s.role)).toEqual(["フック", "共感", "具体策・価値", "ハードル下げ", "行動案内"]);
    expect(a0.funnelLinkTarget).toBe("公式LINE");
    expect(progressOf(r).canCompare).toBe(false);
    const usage = await prisma.aiUsage.findFirstOrThrow({ where: { userId } });
    expect(usage.count).toBe(5);

    await finishAllAnalyses(userId, rid);
    r = await loadResearch(userId, rid);
    expect(progressOf(r).canCompare).toBe(true);
    // 本人が保存した分析は、AIで上書きしない
    await expect(draftAnalysis(userId, r.accounts[0].posts[0].id)).rejects.toThrow("すでに自分で直した");

    // 横断比較: AIの下書きは4項目すべてに、この調査の投稿の根拠が付く
    await draftComparison(userId, rid);
    r = await loadResearch(userId, rid);
    const draft = comparisonOf(r)!;
    const posts = evidencePostsOf(r);
    expect(validateComparison(draft, posts)).toBeNull();
    expect(r.comparison!.author).toBe("ai");
    expect(r.comparison!.finalizedAt).toBeNull();
    // 確定していない横断比較は、投稿案づくりに引き継がない
    expect((await getHandoffContext(userId)).borrow).toBeNull();

    // 根拠を外すと確定できない
    await expect(saveComparison(userId, rid, { ...draft, gaps: [{ point: "一般論", evidence: [] }] }, { finalize: true })).rejects.toThrow("④ 空いているところ");
    await saveComparison(userId, rid, draft, { finalize: true });
    r = await loadResearch(userId, rid);
    expect(r.comparison!.author).toBe("user");
    expect(r.comparison!.finalizedAt).not.toBeNull();
    const handoff = await getHandoffContext(userId, { researchId: rid });
    expect(handoff.borrow).toContain(draft.borrow.pattern);
    expect(handoff.gaps.length).toBeGreaterThan(0);
    expect(handoff.researchId).toBe(rid);

    // CSV: 見出し＋5行、9列
    const csv = researchCsv(r);
    const lines = csv.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines[0]).toBe(SHEET_COLUMNS.join(","));
    expect(lines[1].startsWith("comp_0,https://www.threads.com/@comp_0,https://www.threads.com/@comp_0/post/P0,")).toBe(true);
    expect(csv).not.toContain("'");
    expect(csv).toContain("自分も夜だけやっていて、続きが気になった");

    // xlsx: 1枚目は9列の表、2枚目は横断比較（根拠つき）
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await researchXlsx(r, "Asia/Tokyo")) as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet("競合分析")!;
    expect((sheet.getRow(1).values as string[]).slice(1)).toEqual([...SHEET_COLUMNS]);
    expect(sheet.rowCount).toBe(6);
    expect(sheet.getRow(2).getCell(1).value).toBe("comp_0");
    expect(String(sheet.getRow(2).getCell(6).value)).toMatch(/^いいね100・返信10（\d{4}\/\d{2}\/\d{2}時点）$/);
    const comp = wb.getWorksheet("横断比較")!;
    const labels = new Set<string>();
    comp.eachRow((row, i) => {
      if (i === 1) return;
      labels.add(String(row.getCell(1).value));
      expect(String(row.getCell(3).value)).toMatch(/https:\/\/www\.threads\.com\/@comp_\d\/post\/P\d/);
    });
    expect([...labels]).toEqual(["① 共通点", "② 違い", "③ 借りる型", "④ 空いているところ"]);
    expect(wb.getWorksheet("調査の設定")).toBeDefined();
  });

  it("learning mode: no AI drafts; the AI view comes only after the user finishes", async () => {
    const userId = await setupUser("learning");
    const rid = await createResearch(userId, { targetDesc: "肩こり改善の発信", keywords: ["肩こり"] });
    await addAccounts(userId, rid, 5);
    const r = await loadResearch(userId, rid);
    const postId = r.accounts[0].posts[0].id;
    await expect(draftAnalysis(userId, postId)).rejects.toThrow("学習モード");
    await saveAnalysis(userId, postId, userAnalysis({ whyReadToEnd: "" }));
    await expect(compareAnalysisWithAi(userId, postId)).rejects.toThrow("なぜ最後まで読んだか");
    await saveAnalysis(userId, postId, userAnalysis());
    await compareAnalysisWithAi(userId, postId);
    const a = await prisma.postAnalysis.findUniqueOrThrow({ where: { postId } });
    expect(a.author).toBe("user");
    expect(a.funnelCta).toBe("LINEで無料でどうぞ"); // 本人の記入は変わらない
    expect(a.aiSnapshot).toMatchObject({ pattern: expect.any(String) });
    await expect(draftComparison(userId, rid)).rejects.toThrow("学習モード");
  });
});

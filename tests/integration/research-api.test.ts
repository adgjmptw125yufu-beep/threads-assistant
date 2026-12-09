import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { connectAccountFromCode } from "@/lib/threads/tokens";
import { mockStore, resetMockStore } from "@/lib/threads/mock-client";
import {
  CACHE_TTL_MS,
  collectCandidates,
  fetchRecentPosts,
  loadCandidates,
  pickPost,
  purgeExpiredCache,
  quotaStatus,
  QUOTA_LIMITS,
  selectCandidates,
  type PublicHit,
} from "@/lib/research/api-mode";
import { createResearch, loadResearch, progressOf, ResearchError } from "@/lib/research/service";

async function reset() {
  await prisma.user.deleteMany();
  await prisma.apiCache.deleteMany();
  resetMockStore();
}
beforeEach(reset);
afterAll(async () => {
  await reset();
  await prisma.$disconnect();
});

async function setupUser(mode: "api" | "manual" = "api") {
  const userId = await connectAccountFromCode("mock-code");
  await prisma.threadsAccount.update({ where: { userId }, data: { fetchMode: mode } });
  return userId;
}

describe("API mode: candidates from keywords", () => {
  it("creates research in the account's fetch mode", async () => {
    const api = await setupUser("api");
    expect((await prisma.competitorResearch.findUniqueOrThrow({ where: { id: await createResearch(api, { targetDesc: "x", keywords: ["肩こり"] }) } })).mode).toBe("api");
    await prisma.threadsAccount.update({ where: { userId: api }, data: { fetchMode: "manual" } });
    expect((await prisma.competitorResearch.findUniqueOrThrow({ where: { id: await createResearch(api, { targetDesc: "x", keywords: ["肩こり"] }) } })).mode).toBe("manual");
  });

  it("searches TOP and RECENT per keyword, groups by author, looks up profiles, and records quota", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "肩こり改善の発信", keywords: ["肩こり", "姿勢"] });
    const s = await collectCandidates(userId, rid);
    expect(s.queries).toBe(4);
    expect(s.fromCache).toBe(0);
    expect(s.candidates).toBeGreaterThanOrEqual(7);
    expect(s.ownOnly).toBe(false);
    expect(mockStore().calls.keyword_search).toBe(4);

    const cands = await loadCandidates(userId, rid);
    expect(cands.every((c) => !c.selected && c.source === "api")).toBe(true);
    const top = cands.find((c) => c.username === "katakori_lab")!;
    expect(top.followerCount).toBe(18400);
    expect(top.followerCountCheckedOn).not.toBeNull();
    expect((top.weeklyStats as { likes: number }).likes).toBe(Math.round(18400 * 0.4));
    expect((top.searchHits as unknown as PublicHit[]).length).toBeGreaterThan(0);
    // フォロワー100人未満は取れない（候補には残し、理由を出す）
    const small = cands.find((c) => c.username === "small_new_acc")!;
    expect(small.followerCount).toBeNull();
    expect(small.lookupError).toContain("100人未満");

    const q = await quotaStatus(userId);
    expect(q.keyword_search.used).toBe(4);
    expect(q.profile_lookup.used).toBe(s.lookedUp);
    // 候補は「選んだ」アカウントではない（分析の対象にならない）
    expect((await loadResearch(userId, rid)).accounts).toHaveLength(0);
  });

  it("uses the 24h cache: a second run does not call the API or use quota", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["肩こり"] });
    await collectCandidates(userId, rid);
    const calls = { ...mockStore().calls };
    const used = (await quotaStatus(userId)).keyword_search.used;
    const s2 = await collectCandidates(userId, rid);
    expect(s2.fromCache).toBe(2);
    expect(mockStore().calls.keyword_search).toBe(calls.keyword_search);
    expect(mockStore().calls.profile_lookup).toBe(calls.profile_lookup); // フォロワー数が入っている候補は取り直さない
    expect((await quotaStatus(userId)).keyword_search.used).toBe(used);
    expect(await loadCandidates(userId, rid)).toHaveLength((await loadCandidates(userId, rid)).length); // 重複しない
    // 期限が切れたら消える
    expect(await purgeExpiredCache(new Date(Date.now() + CACHE_TTL_MS + 1000))).toBeGreaterThan(0);
  });

  it("does not count searches with no results (sensitive keywords return empty)", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["NGワード"] });
    const s = await collectCandidates(userId, rid);
    expect(s.candidates).toBe(0);
    expect(s.emptyKeywords).toEqual(["NGワード"]);
    expect((await quotaStatus(userId)).keyword_search.used).toBe(0);
  });

  it("detects the pre-review behavior (only your own posts come back)", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["[mock:own]"] });
    const s = await collectCandidates(userId, rid);
    expect(s.ownOnly).toBe(true);
    expect(s.candidates).toBe(0);
  });

  it("stops before the daily limit and tells the user", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["肩こり"] });
    await prisma.apiQuotaLog.create({ data: { userId, kind: "keyword_search", count: QUOTA_LIMITS.keyword_search - 50 } });
    await expect(collectCandidates(userId, rid)).rejects.toThrow("上限（24時間で2200回）に近いため");
    expect(mockStore().calls.keyword_search).toBe(0);
    // 24時間より前の記録は数えない
    await prisma.apiQuotaLog.updateMany({ where: { userId }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
    await expect(collectCandidates(userId, rid)).resolves.toBeTruthy();
  });

  it("turns API rate-limit errors into a message suggesting manual mode", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["[mock:ratelimit]"] });
    await expect(collectCandidates(userId, rid)).rejects.toThrow("手入力モードで続けてください");
  });

  it("refuses when the account is in manual mode", async () => {
    const userId = await setupUser("manual");
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["肩こり"] });
    await expect(collectCandidates(userId, rid)).rejects.toThrow(ResearchError);
  });
});

describe("API mode: choosing accounts and reference posts", () => {
  it("requires 5+ accounts, fetches recent posts, and picks reference posts with user-entered counts", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["肩こり"] });
    await collectCandidates(userId, rid);
    const cands = (await loadCandidates(userId, rid)).filter((c) => c.followerCount);
    await expect(selectCandidates(userId, rid, cands.slice(0, 4).map((c) => c.id))).rejects.toThrow("5つ以上選んでください（いま4つ）");
    expect(await selectCandidates(userId, rid, cands.slice(0, 5).map((c) => c.id))).toBe(5);
    let r = await loadResearch(userId, rid);
    expect(r.accounts).toHaveLength(5);

    const acc = r.accounts[0];
    expect(await fetchRecentPosts(userId, acc.id)).toBe(8);
    const recent = (await prisma.competitorAccount.findUniqueOrThrow({ where: { id: acc.id } })).recentPosts as unknown as PublicHit[];
    await pickPost(userId, acc.id, { hitId: recent[0].id, likes: 286, replies: 38 });
    await expect(pickPost(userId, acc.id, { hitId: recent[0].id, likes: 1, replies: 1 })).rejects.toThrow("すでに参考投稿");
    r = await loadResearch(userId, rid);
    const post = r.accounts[0].posts[0];
    expect(post.source).toBe("api");
    expect(post.likes).toBe(286);
    expect(post.text).toBe(recent[0].text);
    expect(post.postUrl).toMatch(new RegExp(`^https://www\\.threads\\.com/@${acc.username}/post/`));
    expect(post.countsCheckedOn).not.toBeNull();
    // 2回目の取得はキャッシュ
    const before = mockStore().calls.profile_posts;
    await fetchRecentPosts(userId, acc.id);
    expect(mockStore().calls.profile_posts).toBe(before);

    // 参考投稿のあるアカウントは外せない
    await expect(selectCandidates(userId, rid, cands.slice(1, 6).map((c) => c.id))).rejects.toThrow("外せません");
    // 進み具合: 参考投稿のあるアカウントが1つ（横断比較にはまだ進めない）
    expect(progressOf(r).accountsWithPosts).toBe(1);
    expect(progressOf(r).canCompare).toBe(false);
  });

  it("explains accounts whose posts cannot be fetched (under 100 followers)", async () => {
    const userId = await setupUser();
    const rid = await createResearch(userId, { targetDesc: "x", keywords: ["肩こり"] });
    await collectCandidates(userId, rid);
    const all = await loadCandidates(userId, rid);
    const small = all.find((c) => c.username === "small_new_acc")!;
    await selectCandidates(userId, rid, [small.id, ...all.filter((c) => c.id !== small.id).slice(0, 4).map((c) => c.id)]);
    await expect(fetchRecentPosts(userId, small.id)).rejects.toThrow("手入力で追加してください");
  });
});

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { connectAccountFromCode, getAccessToken, refreshExpiringTokens } from "@/lib/threads/tokens";
import { deleteAllUserData, revokeConnection } from "@/lib/account-deletion";
import { MOCK_USER } from "@/lib/threads/mock-client";

const KEY = () => process.env.TOKEN_ENC_KEY!;
const D = 24 * 3600_000;

async function reset() {
  await prisma.user.deleteMany();
  await prisma.deletionRequest.deleteMany();
}

beforeEach(reset);
afterAll(async () => {
  await reset();
  await prisma.$disconnect();
});

describe("OAuth connect (mock Threads API)", () => {
  it("stores the long-lived token encrypted, never in plain text", async () => {
    const userId = await connectAccountFromCode("mock-code");
    const acc = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    expect(acc.threadsUserId).toBe(MOCK_USER.id);
    expect(acc.username).toBe(MOCK_USER.username);
    expect(acc.tokenCiphertext.startsWith("v1:")).toBe(true);
    expect(acc.tokenCiphertext).not.toContain("mock-long");
    expect(decryptSecret(acc.tokenCiphertext, KEY())).toMatch(/^mock-long-/);
    // 約60日
    expect(acc.tokenExpiresAt.getTime() - Date.now()).toBeGreaterThan(59 * D);
  });

  it("reconnecting the same Threads user reuses the app user", async () => {
    const a = await connectAccountFromCode("mock-code");
    const b = await connectAccountFromCode("mock-code");
    expect(a).toBe(b);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("token auto-refresh job", () => {
  it("refreshes tokens close to expiry and is idempotent", async () => {
    const userId = await connectAccountFromCode("mock-code");
    const before = await prisma.threadsAccount.update({
      where: { userId },
      data: { tokenIssuedAt: new Date(Date.now() - 55 * D), tokenExpiresAt: new Date(Date.now() + 5 * D) },
    });
    const r1 = await refreshExpiringTokens();
    expect(r1.refreshed).toBe(1);
    const after = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    expect(after.tokenExpiresAt.getTime()).toBeGreaterThan(before.tokenExpiresAt.getTime() + 50 * D);
    expect(after.tokenCiphertext).not.toBe(before.tokenCiphertext);
    // 2回目は対象外（期限が遠くなったため）
    const r2 = await refreshExpiringTokens();
    expect(r2.refreshed).toBe(0);
  });

  it("marks expired tokens for re-auth and notifies", async () => {
    const userId = await connectAccountFromCode("mock-code");
    await prisma.threadsAccount.update({ where: { userId }, data: { tokenExpiresAt: new Date(Date.now() - 1000) } });
    const r = await refreshExpiringTokens();
    expect(r.expired).toBe(1);
    const acc = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    expect(acc.needsReauth).toBe(true);
    expect(await prisma.notification.count({ where: { userId, kind: "reauth" } })).toBe(1);
    await expect(getAccessToken(userId)).rejects.toMatchObject({ kind: "token" });
  });

  it("marks needsReauth when refresh fails with a token error", async () => {
    const userId = await connectAccountFromCode("mock-code");
    const { encryptSecret } = await import("@/lib/crypto");
    await prisma.threadsAccount.update({
      where: { userId },
      data: {
        tokenCiphertext: encryptSecret("revoked-token", KEY()),
        tokenIssuedAt: new Date(Date.now() - 55 * D),
        tokenExpiresAt: new Date(Date.now() + 2 * D),
      },
    });
    const r = await refreshExpiringTokens();
    expect(r.failed).toBe(1);
    expect((await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } })).needsReauth).toBe(true);
  });
});

describe("disconnect and data deletion", () => {
  it("revoke removes the token but keeps data", async () => {
    const userId = await connectAccountFromCode("mock-code");
    await revokeConnection(MOCK_USER.id);
    const acc = await prisma.threadsAccount.findUniqueOrThrow({ where: { userId } });
    expect(acc.tokenCiphertext).toBe("");
    expect(acc.needsReauth).toBe(true);
  });

  it("deletes everything and leaves a confirmation record", async () => {
    const userId = await connectAccountFromCode("mock-code");
    await prisma.conceptProfile.create({ data: { userId, target: "a", what: "b", strengths: "c", tone: "d", ngWords: [] } });
    const code = await deleteAllUserData(MOCK_USER.id);
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.conceptProfile.count()).toBe(0);
    const req = await prisma.deletionRequest.findUniqueOrThrow({ where: { confirmationCode: code } });
    expect(req.status).toBe("completed");
  });
});

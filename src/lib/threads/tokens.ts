import type { ThreadsAccount } from "@prisma/client";
import { prisma } from "@/lib/db";
import { env, threadsScopes } from "@/lib/env";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { ThreadsApiError } from "./errors";
import { threadsClient } from "./index";
import type { ThreadsProfile } from "./types";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** 長期トークンは発行から24時間たたないと更新できない（公式） */
export const MIN_TOKEN_AGE_MS = 24 * HOUR;
/** 期限の何日前から更新するか */
export const REFRESH_WINDOW_MS = 10 * DAY;
/** 権限の付与は90日で切れる（公開プロフィールは更新で延長） */
export const PERMISSION_GRANT_MS = 90 * DAY;

export type RefreshDecision = "refresh" | "too_early" | "not_needed" | "expired";

/** トークンを更新すべきかを判定する（純粋関数） */
export function refreshDecision(
  acc: Pick<ThreadsAccount, "tokenIssuedAt" | "tokenExpiresAt">,
  now: Date = new Date(),
): RefreshDecision {
  const t = now.getTime();
  if (acc.tokenExpiresAt.getTime() <= t) return "expired";
  if (acc.tokenExpiresAt.getTime() - t > REFRESH_WINDOW_MS) return "not_needed";
  if (t - acc.tokenIssuedAt.getTime() < MIN_TOKEN_AGE_MS) return "too_early";
  return "refresh";
}

function profileData(me: ThreadsProfile) {
  return {
    username: me.username,
    name: me.name ?? null,
    profilePictureUrl: me.threads_profile_picture_url || null,
    biography: me.threads_biography ?? null,
    isVerified: !!me.is_verified,
  };
}

/** Threadsで変えた名前・アイコン・ユーザーネームなどを取り直して保存する（アイコンのURLは期限があるので毎日取り直す） */
export async function refreshProfile(userId: string): Promise<void> {
  const { token, account } = await getAccessToken(userId);
  const me = await threadsClient().getMe(token);
  await prisma.threadsAccount.update({ where: { id: account.id }, data: profileData(me) });
}

/**
 * OAuth の認可コードからアカウントを連携し、ユーザーIDを返す。
 * 短期トークン → 長期トークンに交換し、暗号化して保存する。
 */
export async function connectAccountFromCode(code: string): Promise<string> {
  const client = threadsClient();
  const short = await client.exchangeCode(code);
  const long = await client.exchangeLongLived(short.access_token);
  const me = await client.getMe(long.access_token);

  const now = new Date();
  const data = {
    ...profileData(me),
    tokenCiphertext: encryptSecret(long.access_token, env().TOKEN_ENC_KEY),
    tokenExpiresAt: new Date(now.getTime() + long.expires_in * 1000),
    tokenIssuedAt: now,
    permissionExpiresAt: new Date(now.getTime() + PERMISSION_GRANT_MS),
    scopes: threadsScopes(),
    needsReauth: false,
    lastRefreshError: null,
  };

  const existing = await prisma.threadsAccount.findUnique({ where: { threadsUserId: me.id } });
  if (existing) {
    await prisma.threadsAccount.update({ where: { id: existing.id }, data });
    return existing.userId;
  }
  const user = await prisma.user.create({
    data: { account: { create: { threadsUserId: me.id, ...data } } },
  });
  return user.id;
}

/** API呼び出し用に復号したトークンを返す。期限切れなら再連携を要求する */
export async function getAccessToken(userId: string): Promise<{ token: string; account: ThreadsAccount }> {
  const account = await prisma.threadsAccount.findUnique({ where: { userId } });
  if (!account || !account.tokenCiphertext) {
    throw new ThreadsApiError("token", "Threads account is not connected");
  }
  if (account.needsReauth || account.tokenExpiresAt.getTime() <= Date.now()) {
    if (!account.needsReauth) {
      await prisma.threadsAccount.update({ where: { id: account.id }, data: { needsReauth: true } });
    }
    throw new ThreadsApiError("token", "Access token expired. Please reconnect.");
  }
  return { token: decryptSecret(account.tokenCiphertext, env().TOKEN_ENC_KEY), account };
}

/** APIエラーが再連携の必要なものなら、アカウントに印を付けて通知する */
export async function markNeedsReauthIfNeeded(userId: string, err: unknown) {
  if (err instanceof ThreadsApiError && err.needsReauth) {
    await prisma.threadsAccount.updateMany({ where: { userId }, data: { needsReauth: true } });
    await prisma.notification.create({
      data: {
        userId,
        kind: "reauth",
        message: "Threadsとの連携が切れました。設定画面から再連携してください。",
        link: "/settings",
      },
    });
  }
}

export interface RefreshResult {
  checked: number;
  refreshed: number;
  failed: number;
  expired: number;
}

/** 期限が近いトークンをまとめて更新する（ジョブから呼ぶ。何度実行しても安全） */
export async function refreshExpiringTokens(now: Date = new Date()): Promise<RefreshResult> {
  const candidates = await prisma.threadsAccount.findMany({
    where: {
      needsReauth: false,
      tokenCiphertext: { not: "" },
      tokenExpiresAt: { lte: new Date(now.getTime() + REFRESH_WINDOW_MS) },
    },
  });
  const result: RefreshResult = { checked: candidates.length, refreshed: 0, failed: 0, expired: 0 };
  const key = env().TOKEN_ENC_KEY;

  for (const acc of candidates) {
    const decision = refreshDecision(acc, now);
    if (decision === "expired") {
      result.expired++;
      await markNeedsReauthIfNeeded(acc.userId, new ThreadsApiError("token", "expired"));
      continue;
    }
    if (decision !== "refresh") continue;
    try {
      const current = decryptSecret(acc.tokenCiphertext, key);
      const next = await threadsClient().refreshLongLived(current);
      await prisma.threadsAccount.update({
        where: { id: acc.id },
        data: {
          tokenCiphertext: encryptSecret(next.access_token, key),
          tokenIssuedAt: now,
          tokenExpiresAt: new Date(now.getTime() + next.expires_in * 1000),
          lastRefreshError: null,
        },
      });
      result.refreshed++;
    } catch (e) {
      result.failed++;
      const message = e instanceof Error ? e.message : String(e);
      await prisma.threadsAccount.update({ where: { id: acc.id }, data: { lastRefreshError: message.slice(0, 500) } });
      await markNeedsReauthIfNeeded(acc.userId, e);
    }
  }
  return result;
}

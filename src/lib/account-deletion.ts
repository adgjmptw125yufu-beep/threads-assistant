import { prisma } from "@/lib/db";
import { randomToken } from "@/lib/crypto";

/** 連携だけを解除する（トークンを消し、データは残す） */
export async function revokeConnection(threadsUserId: string) {
  await prisma.threadsAccount.updateMany({
    where: { threadsUserId },
    data: { tokenCiphertext: "", needsReauth: true },
  });
}

/**
 * ユーザーのデータをすべて削除する（Meta のデータ削除リクエスト／設定画面の「データを削除」）。
 * 削除の確認コードを返す。確認ページのため DeletionRequest だけは残す。
 */
export async function deleteAllUserData(threadsUserId: string): Promise<string> {
  const confirmationCode = randomToken(12);
  await prisma.$transaction(async (tx) => {
    await tx.deletionRequest.create({ data: { threadsUserId, confirmationCode, status: "received" } });
    const account = await tx.threadsAccount.findUnique({ where: { threadsUserId } });
    if (account) {
      await tx.user.delete({ where: { id: account.userId } }); // 関連データは onDelete: Cascade で消える
    }
    await tx.deletionRequest.update({
      where: { confirmationCode },
      data: { status: "completed", completedAt: new Date() },
    });
  });
  return confirmationCode;
}

import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Meta のデータ削除リクエストの確認ページ */
export default async function DeletionStatusPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const req = code ? await prisma.deletionRequest.findUnique({ where: { confirmationCode: code } }) : null;
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">データ削除の状況</h1>
      {!req ? (
        <p className="text-sm text-muted-foreground">確認コードが見つかりません。</p>
      ) : (
        <div className="space-y-1 text-sm">
          <p>確認コード: <code>{req.confirmationCode}</code></p>
          <p>状態: {req.status === "completed" ? "削除が完了しました" : "削除を受け付けました"}</p>
          <p>受付日時: {req.createdAt.toISOString()}</p>
        </div>
      )}
    </div>
  );
}

import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatTz } from "@/lib/time";
import { InsightsNav, SyncNowButton } from "@/components/app/insights-nav";

export default async function InsightsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const acc = user.account;
  const unclassified = acc ? await prisma.ownPost.count({ where: { accountId: acc.id, pattern: null } }) : 0;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">自分の投稿の分析</h1>
          <p className="text-xs text-muted-foreground">
            {acc?.insightsSyncedAt ? `最終取り込み: ${formatTz(acc.insightsSyncedAt, user.timezone)}（毎日自動で取り込みます）` : "まだ取り込んでいません"}
            {unclassified > 0 && ` ・ 未分類 ${unclassified}件`}
          </p>
        </div>
        <Suspense>
          <SyncNowButton />
        </Suspense>
      </div>
      <Suspense>
        <InsightsNav />
      </Suspense>
      {children}
      <p className="text-[11px] text-muted-foreground">
        率は表示回数100以上の投稿だけで計算しています。表示回数（views）とシェア（shares）は、Threads公式で「開発中の指標」です。返信数に、返信への返信は含まれません。
      </p>
    </div>
  );
}

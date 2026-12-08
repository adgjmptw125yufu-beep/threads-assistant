import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { BottomNav, SideNav } from "@/components/app/nav";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const account = user.account;

  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-60 shrink-0 border-r border-border p-4 md:block">
        <Link href="/dashboard" className="mb-6 block px-3 text-sm font-bold">
          <span className="text-coral">Threads</span>運用アシスタント
        </Link>
        <SideNav />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-border px-4">
          <Link href="/dashboard" className="whitespace-nowrap text-sm font-bold md:hidden">
            <span className="text-coral">Threads</span>
            <span className="hidden sm:inline">運用アシスタント</span>
          </Link>
          <div className="ml-auto flex items-center gap-2 text-sm">
            {account && (
              <>
                <Badge variant={account.fetchMode === "api" ? "default" : "sky"}>
                  <span className="hidden sm:inline">取得モード:&nbsp;</span>
                  {account.fetchMode}
                </Badge>
                <span className="hidden text-muted-foreground sm:inline">@{account.username}</span>
              </>
            )}
            <form action="/api/auth/logout" method="post">
              <button className="whitespace-nowrap rounded-full px-3 py-1 text-xs text-muted-foreground hover:bg-muted">ログアウト</button>
            </form>
          </div>
        </header>
        {account?.needsReauth && (
          <div role="alert" className="border-b border-danger/20 bg-red-50 px-4 py-2 text-sm text-danger">
            Threadsとの連携が切れています。予約投稿やデータ取得が止まっています。
            <a href="/api/auth/threads/login" className="ml-2 font-semibold underline">再連携する</a>
          </div>
        )}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-24 md:pb-8">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}

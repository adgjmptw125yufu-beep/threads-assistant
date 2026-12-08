import Link from "next/link";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-4xl items-center px-4">
          <Link href="/" className="font-bold">
            <span className="text-coral">Threads</span>運用アシスタント
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">{children}</main>
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        <Link href="/privacy" className="hover:underline">プライバシーポリシー</Link>
        <span className="mx-2">・</span>
        <Link href="/terms" className="hover:underline">利用規約</Link>
      </footer>
    </div>
  );
}

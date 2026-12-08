import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Threads運用アシスタント",
  description: "競合分析・投稿案の作成と予約・自分の投稿分析を1つにまとめたThreads運用アシスタント",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

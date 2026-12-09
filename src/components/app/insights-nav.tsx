"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { syncNowAction } from "@/server/insights-actions";
import { RefreshCw } from "lucide-react";

/** 「今すぐ取り込む」。終わったら、いま見ている画面・期間に戻る */
export function SyncNowButton() {
  const pathname = usePathname();
  const sp = useSearchParams();
  return (
    <form action={syncNowAction}>
      <input type="hidden" name="back" value={`${pathname}?period=${sp.get("period") ?? "30"}`} />
      <Button type="submit" variant="outline" size="sm" data-testid="sync-now">
        <RefreshCw className="h-4 w-4" />今すぐ取り込む
      </Button>
    </form>
  );
}

const TABS = [
  { href: "/insights", label: "概要" },
  { href: "/insights/patterns", label: "パターン別" },
  { href: "/insights/hooks", label: "フック" },
  { href: "/insights/timing", label: "時間帯" },
  { href: "/insights/posts", label: "投稿一覧" },
];

export function InsightsNav() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const period = sp.get("period") ?? "30";
  const synced = sp.get("synced");
  const error = sp.get("error");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="-mx-1 flex gap-1 overflow-x-auto text-sm" aria-label="分析の画面">
          {TABS.map((t) => (
            <Link
              key={t.href}
              href={`${t.href}?period=${period}`}
              className={cn("whitespace-nowrap rounded-full px-3.5 py-1.5", pathname === t.href ? "bg-coral text-white" : "text-muted-foreground hover:bg-muted")}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="inline-flex rounded-full border border-border bg-white p-1 text-xs" role="group" aria-label="期間">
          {["7", "30", "90"].map((p) => (
            <Link key={p} href={`${pathname}?period=${p}`} className={cn("rounded-full px-3 py-1", period === p ? "bg-sky-soft font-semibold text-sky-900" : "text-muted-foreground")}>
              {p}日
            </Link>
          ))}
        </div>
      </div>
      {synced && <p className="rounded-xl bg-green-50 px-4 py-2 text-sm text-success" role="status">{synced}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}

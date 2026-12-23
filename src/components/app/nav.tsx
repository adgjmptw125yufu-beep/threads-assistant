"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarClock, Compass, FileText, Home, PenSquare, Search, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

export const NAV_ITEMS = [
  { href: "/dashboard", label: "ホーム", icon: Home, ready: true },
  { href: "/research", label: "競合分析", icon: Search, ready: true },
  { href: "/onboarding/concept", label: "アカウント設計", icon: Compass, ready: true },
  { href: "/drafts", label: "投稿案", icon: PenSquare, ready: true },
  { href: "/schedule", label: "予約", icon: CalendarClock, ready: true },
  { href: "/insights", label: "分析", icon: BarChart3, ready: true },
  { href: "/reports", label: "改善レポート", icon: FileText, ready: true },
  { href: "/settings", label: "設定", icon: Settings, ready: true },
] as const;

export function SideNav() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {NAV_ITEMS.map(({ href, label, icon: Icon, ready }) => {
        const active = pathname.startsWith(href.split("/").slice(0, 2).join("/"));
        if (!ready) {
          return (
            <span key={href} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground/60" aria-disabled>
              <Icon className="h-4 w-4" />
              {label}
              <span className="ml-auto text-[10px]">準備中</span>
            </span>
          );
        }
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-muted",
              active && "bg-coral-soft font-semibold text-coral-strong",
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-border bg-white md:hidden">
      {NAV_ITEMS.filter((i) => i.href !== "/onboarding/concept" && i.href !== "/reports" && i.href !== "/settings").map(({ href, label, icon: Icon, ready }) => {
        const active = pathname.startsWith(href.split("/").slice(0, 2).join("/"));
        const cls = cn(
          "flex flex-col items-center gap-0.5 py-2 text-[11px]",
          active ? "text-coral-strong" : "text-muted-foreground",
          !ready && "opacity-40",
        );
        return ready ? (
          <Link key={href} href={href} className={cls}>
            <Icon className="h-5 w-5" />
            {label}
          </Link>
        ) : (
          <span key={href} className={cls} aria-disabled>
            <Icon className="h-5 w-5" />
            {label}
          </span>
        );
      })}
    </nav>
  );
}

import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { CheckResult } from "@/lib/checks";
import { cn } from "@/lib/utils";

const ICON = { pass: CheckCircle2, warn: AlertTriangle, fail: XCircle } as const;
const COLOR = { pass: "text-success", warn: "text-warning", fail: "text-danger" } as const;

/** 投稿前チェックの結果一覧 */
export function CheckList({ checks, compact = false }: { checks: CheckResult[]; compact?: boolean }) {
  const shown = compact ? checks.filter((c) => c.status !== "pass") : checks;
  if (compact && !shown.length) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-success">
        <CheckCircle2 className="h-3.5 w-3.5" /> チェックはすべてOK
      </p>
    );
  }
  return (
    <ul className="space-y-1.5" data-testid="check-list">
      {shown.map((c) => {
        const Icon = ICON[c.status];
        return (
          <li key={c.id} className="flex items-start gap-2 text-xs" data-check={c.id} data-status={c.status}>
            <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", COLOR[c.status])} aria-label={c.status} />
            <span>
              <b className="font-semibold">{c.label}</b>: {c.message}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function CheckSummary({ checks }: { checks: CheckResult[] }) {
  const fail = checks.filter((c) => c.status === "fail").length;
  const warn = checks.filter((c) => c.status === "warn").length;
  if (fail) return <span className="text-xs font-medium text-danger">要修正 {fail}件</span>;
  if (warn) return <span className="text-xs font-medium text-warning">確認 {warn}件</span>;
  return <span className="text-xs font-medium text-success">チェックOK</span>;
}

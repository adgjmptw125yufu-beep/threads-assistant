import { Badge } from "@/components/ui/badge";

const DRAFT: Record<string, { label: string; variant: "muted" | "sky" | "default" | "success" | "danger" | "warning" }> = {
  draft: { label: "下書き", variant: "muted" },
  approved: { label: "承認済み", variant: "sky" },
  scheduled: { label: "予約中", variant: "default" },
  published: { label: "公開済み", variant: "success" },
  failed: { label: "失敗", variant: "danger" },
};
const SCHEDULE: Record<string, { label: string; variant: "muted" | "sky" | "default" | "success" | "danger" | "warning" }> = {
  scheduled: { label: "予約中", variant: "default" },
  publishing: { label: "公開処理中", variant: "warning" },
  published: { label: "公開済み", variant: "success" },
  failed: { label: "失敗", variant: "danger" },
  canceled: { label: "取り消し", variant: "muted" },
};

export function DraftStatusBadge({ status }: { status: string }) {
  const s = DRAFT[status] ?? { label: status, variant: "muted" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}
export function ScheduleStatusBadge({ status }: { status: string }) {
  const s = SCHEDULE[status] ?? { label: status, variant: "muted" as const };
  return <Badge variant={s.variant} data-status={status}>{s.label}</Badge>;
}

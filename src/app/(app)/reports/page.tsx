import { aiProvider } from "@/lib/ai/provider";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatTz } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ReportGenerateForm } from "@/components/app/report-generate-form";

export const maxDuration = 120;

export default async function ReportsPage() {
  const user = await requireUser();
  const reports = await prisma.improvementReport.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 50 });
  const tz = user.timezone;
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">改善レポート</h1>
      <Card>
        <CardHeader>
          <CardTitle>レポートを作る</CardTitle>
          <CardDescription>{aiProvider() === "manual" ? "毎週月曜に、レポートを作るお知らせが届きます。ここからいつでも作れます（claude.ai にコピー＆貼り付けで頼むので無料です）。" : "毎週月曜に、先週分のレポートを自動で作ります。今すぐ作ることもできます（AIを1回使います）。"}</CardDescription>
        </CardHeader>
        <CardContent>
          <ReportGenerateForm />
        </CardContent>
      </Card>
      {reports.length === 0 ? (
        <p className="text-sm text-muted-foreground">まだレポートがありません。</p>
      ) : (
        <ul className="space-y-2" data-testid="report-list">
          {reports.map((r) => (
            <li key={r.id}>
              <Link href={`/reports/${r.id}`} className="block rounded-2xl border border-border bg-white p-4 hover:bg-muted/40">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {formatTz(r.periodStart, tz, "M/d")}〜{formatTz(new Date(r.periodEnd.getTime() - 1), tz, "M/d")}
                  </span>
                  <Badge variant={r.trigger === "weekly" ? "sky" : "muted"}>{r.trigger === "weekly" ? "週次" : "手動"}</Badge>
                  <span>{formatTz(r.createdAt, tz)} 作成</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm">{r.summary}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

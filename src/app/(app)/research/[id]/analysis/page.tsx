import Link from "next/link";
import { Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { progressOf, toAnalysisLike } from "@/lib/research/service";
import { loadResearchOr404 } from "@/lib/research/load";
import { sheetRowsOf } from "@/lib/research/export";
import { SHEET_COLUMNS } from "@/lib/research/core";
import { aiUsageToday } from "@/lib/ai/usage";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AnalysisStatus, ExportButtons, Flash, ResearchSteps, SheetExample } from "@/components/app/research-ui";
import { draftAllAnalysesAction } from "@/server/research-actions";

export const maxDuration = 300;

/** 長い列は狭く折り返す。URL列は短く見せてリンクにする */
const WIDTH = ["w-28", "w-36", "w-36", "w-52", "w-72", "w-32", "w-64", "w-72", "w-56"];

export default async function AnalysisTablePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const r = await loadResearchOr404(user.id, id);
  const progress = progressOf(r);
  const rows = sheetRowsOf(r);
  const posts = r.accounts.flatMap((a) => a.posts);
  const undrafted = posts.filter((p) => !p.analysis).length;
  const usage = await aiUsageToday(user.id);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href={`/research/${id}`} className="text-sm text-coral hover:underline">
          ← アカウントと参考投稿
        </Link>
        <h1 className="text-xl font-bold">投稿ごとの分析</h1>
        <p className="text-xs text-muted-foreground">{r.targetDesc}</p>
      </div>
      <ResearchSteps id={id} current="analysis" progress={progress} finalized={!!r.comparison?.finalizedAt} />
      <Flash msg={sp.msg} error={sp.error} />

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="text-sm">
            <p>
              <span className="font-semibold">{progress.analyzed}</span> / {progress.posts} 件 完成
              {user.assistMode === "learning" ? (
                <span className="ml-2 text-xs text-muted-foreground">学習モード: まず自分で書き、あとでAIの見立てと比べます</span>
              ) : (
                <span className="ml-2 text-xs text-muted-foreground">時短モード: AIが下書きし、あなたが直します（「なぜ最後まで読んだか」はあなたが書きます）</span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">今日のAI利用: {usage.used} / {usage.limit} 回</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {user.assistMode === "quick" && undrafted > 0 && (
              <form action={draftAllAnalysesAction}>
                <input type="hidden" name="researchId" value={id} />
                <Button type="submit" size="sm" data-testid="draft-all">
                  <Sparkles className="h-4 w-4" />
                  まだの{undrafted}件をAIで下書き
                </Button>
              </form>
            )}
            <ExportButtons id={id} />
          </div>
        </CardContent>
      </Card>

      <SheetExample />

      {/* PC: 参考シートと同じ9列の表 */}
      <div className="hidden overflow-x-auto rounded-2xl border border-border bg-white md:block">
        <table className="w-max min-w-full text-left text-xs" data-testid="sheet-table">
          <thead className="bg-muted/60">
            <tr>
              {SHEET_COLUMNS.map((c, i) => (
                <th key={c} scope="col" className={`${WIDTH[i]} px-3 py-2 align-bottom font-semibold`}>
                  {c}
                </th>
              ))}
              <th scope="col" className="w-24 px-3 py-2 font-semibold">
                状態
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const post = posts[i];
              return (
                <tr key={post.id} className="border-t border-border align-top" data-testid="sheet-row">
                  {row.map((cell, j) => (
                    <td key={j} className={`${WIDTH[j]} whitespace-pre-line break-words px-3 py-2`}>
                      {j === 1 || j === 2 ? (
                        <a href={cell} target="_blank" rel="noopener noreferrer" className="break-all text-sky-800 hover:underline">
                          {cell.replace(/^https:\/\/www\./, "")}
                        </a>
                      ) : (
                        cell || <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  ))}
                  <td className="space-y-1 px-3 py-2">
                    <AnalysisStatus analysis={toAnalysisLike(post.analysis)} />
                    <Link href={`/research/${id}/analysis/${post.id}`} className="block text-coral hover:underline" data-testid="edit-analysis">
                      {post.analysis ? "直す" : "分析する"}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* スマホ: 同じ9項目をカードで */}
      <ul className="space-y-3 md:hidden">
        {rows.map((row, i) => {
          const post = posts[i];
          return (
            <li key={post.id}>
              <Card>
                <CardContent className="space-y-2 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <AnalysisStatus analysis={toAnalysisLike(post.analysis)} />
                    <Link href={`/research/${id}/analysis/${post.id}`} className="text-coral hover:underline">
                      {post.analysis ? "直す" : "分析する"}
                    </Link>
                  </div>
                  <dl className="space-y-1.5">
                    {SHEET_COLUMNS.map((c, j) => (
                      <div key={c}>
                        <dt className="text-[11px] font-semibold text-muted-foreground">{c}</dt>
                        <dd className="whitespace-pre-line break-words">{row[j] || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-3">
        <Button asChild disabled={!progress.canCompare} variant={progress.canCompare ? "default" : "outline"}>
          <Link href={`/research/${id}/compare`} data-testid="go-compare">
            横断比較へ
          </Link>
        </Button>
        {!progress.canCompare && (
          <ul className="text-xs text-muted-foreground" data-testid="compare-blockers">
            {progress.blockers.map((b) => (
              <li key={b}>・{b}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

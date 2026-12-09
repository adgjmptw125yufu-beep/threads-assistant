/** 競合分析の書き出し（CSV と .xlsx）。列は参考シートと同じ9列・同じ順番 */
import ExcelJS from "exceljs";
import { formatInTimeZone } from "date-fns-tz";
import { buildSheetRows, comparisonRows, SHEET_COLUMNS, toCsv } from "./core";
import { comparisonOf, toAnalysisLike, type LoadedResearch } from "./service";

export function sheetRowsOf(r: LoadedResearch): string[][] {
  return buildSheetRows({
    accounts: r.accounts.map((a) => ({
      username: a.username,
      profileUrl: a.profileUrl,
      posts: a.posts.map((p) => ({
        postUrl: p.postUrl,
        text: p.text,
        likes: p.likes,
        replies: p.replies,
        countsCheckedOn: p.countsCheckedOn,
        analysis: toAnalysisLike(p.analysis),
      })),
    })),
  });
}

export function researchCsv(r: LoadedResearch): string {
  return toCsv(SHEET_COLUMNS, sheetRowsOf(r));
}

const WIDTHS = [18, 30, 40, 36, 48, 20, 44, 48, 36];

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.alignment = { vertical: "middle", wrapText: true };
  row.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8594F" } };
  });
  row.height = 32;
}

/** Google スプレッドシートでもそのまま開ける .xlsx（1枚目: 9列の表、2枚目: 横断比較、3枚目: 調査の設定） */
export async function researchXlsx(r: LoadedResearch, tz: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Threads運用アシスタント";

  const ws = wb.addWorksheet("競合分析", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = SHEET_COLUMNS.map((h, i) => ({ header: h, width: WIDTHS[i] }));
  styleHeader(ws.getRow(1));
  for (const row of sheetRowsOf(r)) {
    const added = ws.addRow(row); // xlsx の文字列セルは数式として実行されない
    added.alignment = { vertical: "top", wrapText: true };
  }

  const cs = wb.addWorksheet("横断比較", { views: [{ state: "frozen", ySplit: 1 }] });
  cs.columns = [
    { header: "項目", width: 18 },
    { header: "内容", width: 60 },
    { header: "根拠（アカウント・投稿）", width: 60 },
  ];
  styleHeader(cs.getRow(1));
  const comp = comparisonOf(r);
  if (comp) {
    for (const row of comparisonRows(comp)) cs.addRow(row).alignment = { vertical: "top", wrapText: true };
  } else {
    cs.addRow(["（まだありません）", "", ""]);
  }

  const info = wb.addWorksheet("調査の設定");
  info.columns = [{ width: 18 }, { width: 70 }];
  const status = r.comparison?.finalizedAt ? `確定（${formatInTimeZone(r.comparison.finalizedAt, tz, "yyyy/MM/dd")}）` : "未確定";
  for (const [k, v] of [
    ["調べた日", formatInTimeZone(r.researchedOn, tz, "yyyy/MM/dd")],
    ["競合の対象", r.targetDesc],
    ["検索キーワード", r.keywords.join("、")],
    ["取得モード", r.mode === "api" ? "API" : "手入力"],
    ["横断比較", status],
    ["注意", "反応の数（いいね・返信）は、ユーザーが調べた日の時点のものです"],
  ] as const) {
    const row = info.addRow([k, v]);
    row.getCell(1).font = { bold: true };
    row.alignment = { vertical: "top", wrapText: true };
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** ダウンロード用のファイル名（日本語は filename* で渡す） */
export function contentDisposition(r: LoadedResearch, ext: "csv" | "xlsx", tz: string): string {
  const date = formatInTimeZone(r.researchedOn, tz, "yyyyMMdd");
  const ascii = `competitor-analysis-${date}.${ext}`;
  const ja = `競合分析_${r.targetDesc.replace(/[\\/:*?"<>|\r\n]+/g, " ").slice(0, 30)}_${date}.${ext}`;
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(ja)}`;
}

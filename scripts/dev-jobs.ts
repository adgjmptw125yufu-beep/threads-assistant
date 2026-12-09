/**
 * ローカル開発用のジョブランナー（本番の QStash の代わり）。
 *   npm run jobs:dev       … 動かし続ける
 *   npm run jobs:publish   … 公開ジョブを1回だけ呼ぶ
 * 1分ごとに予約投稿の公開、1時間ごとに公開後の指標（checkpoints）、
 * 1日1回トークン更新と投稿・指標の取り込み、7日ごとに改善レポートのジョブを呼ぶ。
 */
import "dotenv/config";

const base = process.env.APP_URL ?? "http://localhost:3000";
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("CRON_SECRET を .env に設定してください");
  process.exit(1);
}

async function call(path: string, body?: object) {
  try {
    const res = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    console.log(new Date().toISOString(), path, res.status, text);
  } catch (e) {
    console.error(new Date().toISOString(), path, "failed:", (e as Error).message);
  }
}

let tick = 0;
async function loop() {
  await call("/api/jobs/publish");
  if (tick % 60 === 0) await call("/api/jobs/sync-insights", { scope: "checkpoints" });
  if (tick % (24 * 60) === 0) {
    await call("/api/jobs/refresh-tokens");
    await call("/api/jobs/sync-insights", { scope: "daily" });
  }
  if (tick % (7 * 24 * 60) === 0) await call("/api/jobs/weekly-report");
  tick++;
}

if (process.argv.includes("--once")) {
  void call("/api/jobs/publish");
} else {
  void loop();
  setInterval(loop, 60_000);
}

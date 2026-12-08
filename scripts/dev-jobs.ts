/**
 * ローカル開発用のジョブランナー（本番の QStash の代わり）。
 *   npm run jobs:dev       … 動かし続ける
 *   npm run jobs:publish   … 公開ジョブを1回だけ呼ぶ
 * 1分ごとに予約投稿の公開ジョブを、1日1回トークン更新ジョブを呼ぶ。
 */
import "dotenv/config";

const base = process.env.APP_URL ?? "http://localhost:3000";
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("CRON_SECRET を .env に設定してください");
  process.exit(1);
}

async function call(path: string) {
  try {
    const res = await fetch(`${base}${path}`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
    const text = await res.text();
    console.log(new Date().toISOString(), path, res.status, text);
  } catch (e) {
    console.error(new Date().toISOString(), path, "failed:", (e as Error).message);
  }
}

let tick = 0;
async function loop() {
  await call("/api/jobs/publish");
  if (tick % (24 * 60) === 0) await call("/api/jobs/refresh-tokens");
  tick++;
}

if (process.argv.includes("--once")) {
  void call("/api/jobs/publish");
} else {
  void loop();
  setInterval(loop, 60_000);
}

# Threads運用アシスタント 実装計画（ドラフト v0.1）

作成日: 2026-12-08 ／ 対象仕様: `threads_app_dev_prompt.md`

---

## 1. 公式ドキュメントとの差分（第3章との違い）

確認元: https://developers.facebook.com/documentation/threads （2026-12-08 時点。changelog 最新は 2026-08-18）

| # | 項目 | 仕様書 | 公式の現状 | 対応方針 |
|---|---|---|---|---|
| 1 | ベースURL | 記載なし | `graph.threads.com/v1.0`（`graph.threads.net` も可）。認可は `https://threads.com/oauth/authorize`、コード交換は `POST graph.threads.com/oauth/access_token` | `graph.threads.com` を使う。環境変数で差し替え可能にする |
| 2 | 500文字の数え方 | 500文字まで | **絵文字は UTF-8 のバイト数で数える**（例: 4バイトの絵文字は4文字ぶん） | 文字数チェックを公式の数え方に合わせて実装する。画面にも「公式基準の文字数」を出す |
| 3 | 長文 | 500字を超えたら「続き」に分割 | **テキスト添付（text_attachment）で最大10,000字**の長文を付けられる（テキスト投稿のみ。リンクは1つまで） | 既定は仕様どおり「続き」に分割。テキスト添付は選択肢として後で追加（質問3） |
| 4 | リンク数 | 記載なし | 2025-12-22 以降、**ユニークなリンクが6つ以上ある投稿は作成時に失敗**する（`THREADS_API__LINK_LIMIT_EXCEEDED`） | 投稿前チェックに「リンク5つ以下」を追加 |
| 5 | 返信の上限 | 記載なし | 返信は **24時間で1,000件** まで（`threads_publishing_limit` の `reply_quota_usage`。取得には `threads_manage_replies` が必要） | 「続き」は返信として投稿されるため、返信の残り枠も確認する |
| 6 | 公開待ち・二重投稿 | FINISHED まで待つ | コンテナ作成後 **約30秒待ってから公開**が推奨。状態確認は1分に1回、最大5分。**同じ `creation_id` で公開し直しても二重投稿にならず、既存の投稿IDが返る** | 二重投稿の防止に使う。コンテナIDを先にDBへ保存し、リトライ時は同じIDを再利用する |
| 7 | 競合のプロフィール | フォロワー数は手入力想定 | `profile_lookup` で `follower_count` と **直近7日の合計** `likes_count`／`views_count`／`reposts_count`／`quotes_count` が取れる。**投稿ごとの反応数は取れない**（仕様どおり） | APIモードではフォロワー数と7日合計を自動で入れる。投稿ごとの反応数は手入力のまま |
| 8 | 検索結果 | — | `owner` は返らず `username` で判別する。センシティブなキーワードは空配列になる。`me?fields=recently_searched_keywords` で直近の検索語が取れる | 投稿者は `username` でまとめる。0件のときは「キーワードを短くする」案内を出す |
| 9 | トークン | 約60日、期限前に更新 | 長期トークンの更新は **発行から24時間以上たってから**。さらに **権限の付与は90日で切れ、更新で延長されるのは公開プロフィールのみ**。非公開プロフィールの人は90日ごとに再連携が必要 | 更新ジョブは「24時間以上経過かつ期限の10日前」に実行。権限期限も記録し、非公開アカウントには再連携を案内する |
| 10 | インサイト | 記載どおり | `views` と `shares` は「開発中の指標」扱い。ユーザー指標の `since`/`until` は 2024-04-13 より前を指定できない。投稿ごとの `replies` にネストした返信は含まれない。`follower_demographics` はフォロワー100人以上で、`breakdown` の指定が必須。2026-01 以降、Instagram と連携していないアカウントでも `followers_count` を取得できる | 画面に注記を出す。取り込み期間の下限を設ける |
| 11 | アプリ全体の上限 | 記載なし | アプリ×ユーザーごとに「4800 × インプレッション数」回／24時間（インプレッションは最低10として計算）。CPU時間の上限もある | APIの呼び出し回数を記録し、429やエラーコードで処理を止める |
| 12 | AIラベル | 記載なし | コンテナ作成時に `is_made_with_ai=true` を付けると、AI生成のラベルが表示される | 設定で切り替えられるようにする（質問4） |
| 13 | 連携解除 | データ削除コールバック | アプリ設定に **「認可解除コールバックURL」と「データ削除リクエストURL」** の両方を登録する | 両方のエンドポイントを実装する（署名付きリクエストを検証） |
| 14 | 公開前の制限 | 審査前は限定的 | 審査前はアプリの **Threadsテスター** だけが権限を付与できる。認可ドキュメントの `scope` の例には `threads_keyword_search`／`threads_profile_discovery` が載っていない | テスター運用を前提にする。スコープは環境変数で調整できるようにする |

仕様書のとおりだったもの: キーワード検索のパラメータ（`limit` 最大100、`author_username` あり）、2,200クエリ／24時間（0件は数えない）、`profile_lookup`／`profile_posts`（フォロワー100人以上、1,000回／24時間、標準アクセスでは Meta 公式アカウントのみ）、投稿250件／24時間、コンテナの失効24時間、インサイトの指標名、`followers_count` は期間を指定できないこと。

---

## 2. 技術スタック（仕様からの変更点のみ）

| 項目 | 選定 | 理由 |
|---|---|---|
| ジョブ | **Upstash QStash**: 予約の登録時に「予約時刻に届く遅延メッセージ」を1通入れる ＋ 取りこぼし対策の見回り（15分ごと）＋ 日次・週次のスケジュール。ローカルでは開発用ランナーで代用 | 1分ごとの確認だと、Neon のDBが休止できず無料枠を超え、QStash も1,440件/日で無料枠（1,000件/日）を超える。遅延メッセージ方式なら両方とも無料枠に収まる。ジョブの中身はプラットフォームに依存しない関数にし、署名を検証する |
| DB | PostgreSQL（Neon）＋ Prisma。ローカルは Docker の Postgres 16 | 仕様どおり |
| xlsx | `exceljs` | 列幅・折り返し・ヘッダーの書式を付けられる |
| 外部APIのモック | `THREADS_API_MODE=mock` と `AI_PROVIDER=mock` | Metaアプリ・APIキーなしでも開発・E2Eテストを回せるようにする |

---

## 3. ディレクトリ構成

```
threads-assistant/
├─ prisma/
│  ├─ schema.prisma
│  └─ seed.ts                      # 開発用のデモデータ
├─ prompts/                        # AIのシステムプロンプト（第8章）。テキストで管理
│  ├─ post-analysis.md
│  ├─ cross-comparison.md
│  ├─ post-drafts.md
│  ├─ improvement-report.md
│  └─ pattern-classify.md
├─ src/
│  ├─ app/
│  │  ├─ (public)/                 # ログイン, privacy, terms
│  │  ├─ (app)/
│  │  │  ├─ dashboard/
│  │  │  ├─ onboarding/concept/
│  │  │  ├─ research/              # 機能A: 一覧, new, [id]/candidates, [id]/analysis, [id]/compare
│  │  │  ├─ drafts/                # 機能B: 作成, [id] 編集
│  │  │  ├─ schedule/              # カレンダー／一覧
│  │  │  ├─ insights/              # 機能C: overview, patterns, hooks, timing, posts
│  │  │  ├─ reports/               # 改善レポート
│  │  │  └─ settings/
│  │  └─ api/
│  │     ├─ auth/threads/{login,callback,logout}/
│  │     ├─ meta/{deauthorize,data-deletion}/
│  │     ├─ jobs/{publish,refresh-tokens,sync-insights,weekly-report}/
│  │     └─ export/research/[id]/{csv,xlsx}/
│  ├─ lib/
│  │  ├─ threads/                  # APIクライアント（real / mock）、エラーの分類、上限の管理
│  │  ├─ ai/                       # Claude クライアント、zod スキーマ、再生成1回、日次の上限
│  │  ├─ crypto.ts                 # AES-256-GCM
│  │  ├─ auth/session.ts           # 署名付きcookieのセッション
│  │  ├─ patterns.ts               # POST_PATTERNS 定数
│  │  ├─ metrics.ts                # 第7.2章の計算式（純粋関数）
│  │  ├─ checks/                   # 投稿前チェック（文字数・NGワード・誇大表現・類似度…）
│  │  ├─ publisher.ts              # 予約投稿のステートマシン
│  │  └─ time.ts                   # タイムゾーンの変換
│  ├─ components/                  # shadcn/ui と PatternPill など
│  └─ server/                      # Server Actions とリポジトリ層
├─ tests/
│  ├─ unit/                        # Vitest
│  └─ e2e/                         # Playwright（モックモードで実行）
├─ docs/
│  ├─ implementation-plan.md
│  └─ app-review.md
├─ docker-compose.yml              # Postgres
├─ .env.example
└─ README.md
```

---

## 4. Prisma スキーマ（主要部分のドラフト）

```prisma
enum FetchMode      { api manual }
enum PostPattern    { hook empathy question howto story }
enum DraftStatus    { draft approved scheduled published failed }
enum ScheduleStatus { scheduled publishing published failed canceled }
enum DataSource     { api manual }
enum AuthorKind     { ai user }
enum AssistMode     { learning quick }

model User {
  id            String   @id @default(cuid())
  timezone      String   @default("Asia/Tokyo")
  assistMode    AssistMode @default(quick)
  aiDailyLimit  Int      @default(100)
  notifyEmail   String?
  createdAt     DateTime @default(now())
  account       ThreadsAccount?
  concept       ConceptProfile?
  researches    CompetitorResearch[]
  drafts        PostDraft[]
  reports       ImprovementReport[]
  notifications Notification[]
  aiUsage       AiUsage[]
}

model ThreadsAccount {
  id                 String    @id @default(cuid())
  userId             String    @unique
  threadsUserId      String    @unique
  username           String
  name               String?
  profilePictureUrl  String?
  biography          String?
  isPrivate          Boolean?             // 権限延長の可否の判定に使う
  tokenCiphertext    String               // AES-256-GCM（iv:tag:data を base64 で保存）
  tokenExpiresAt     DateTime
  tokenIssuedAt      DateTime             // 24時間ルールの判定
  permissionExpiresAt DateTime?           // 権限の付与（90日）
  scopes             String[]
  fetchMode          FetchMode @default(manual)
  needsReauth        Boolean   @default(false)
  user               User      @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model ApiQuotaLog {            // 検索・プロフィール取得・投稿・返信の上限の記録
  id        String   @id @default(cuid())
  userId    String
  kind      String             // keyword_search | profile_lookup | profile_posts | publish | reply
  count     Int      @default(1)
  createdAt DateTime @default(now())
  @@index([userId, kind, createdAt])
}

model ApiCache {               // 検索結果のキャッシュ（24時間）
  key       String   @id       // userId + endpoint + params のハッシュ
  payload   Json
  expiresAt DateTime
}

model ConceptProfile {
  id        String   @id @default(cuid())
  userId    String   @unique
  target    String   // 誰に
  offerWhat String   // 何を
  strengths String   // 強み・実績
  offer     String?  // オファー
  tone      String   // 口調
  ngWords   String[]
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model CompetitorResearch {
  id          String   @id @default(cuid())
  userId      String
  researchedOn DateTime @default(now())
  targetDesc  String   // 競合の対象
  keywords    String[]
  mode        FetchMode
  accounts    CompetitorAccount[]
  comparison  CrossComparison?
}

model CompetitorAccount {
  id            String  @id @default(cuid())
  researchId    String
  username      String
  profileUrl    String
  followerCount Int?
  followerCountCheckedOn DateTime?
  biography     String?
  pinnedPostUrl String?
  weeklyStats   Json?   // profile_lookup の7日合計
  selected      Boolean @default(false)
  source        DataSource
  posts         CompetitorPost[]
  @@unique([researchId, username])
}

model CompetitorPost {
  id          String    @id @default(cuid())
  accountId   String
  postUrl     String
  text        String
  postedAt    DateTime?
  likes       Int?
  replies     Int?
  countsCheckedOn DateTime?   // 数値の確認日
  source      DataSource
  isReference Boolean   @default(false)   // 参考投稿として選んだか
  analysis    PostAnalysis?
}

model PostAnalysis {
  id               String   @id @default(cuid())
  postId           String   @unique
  hook             String
  structure        Json     // [{step, role, device, text_excerpt}]
  funnelPlacement  String
  funnelCta        String
  funnelLinkTarget String
  funnelOffer      String
  funnelVerified   Boolean  @default(false)  // 実際に登録して中身を確認したか
  insightFact      String
  insightReason    String
  insightIfMe      String
  whyReadToEnd     String?  // 本人だけが書く
  pattern          PostPattern?
  author           AuthorKind               // AIの下書きか、ユーザーの記入か
  aiSnapshot       Json?    // 学習モードで比べる「AIの見立て」
  updatedAt        DateTime @updatedAt
}

model CrossComparison {
  id          String  @id @default(cuid())
  researchId  String  @unique
  common      Json    // [{point, evidence:[{account, url}]}]
  differences Json
  borrow      Json    // {pattern, reason, evidence}
  gaps        Json
  author      AuthorKind
  finalizedAt DateTime?
}

model PostDraft {
  id           String      @id @default(cuid())
  userId       String
  batchId      String?     // 同じテーマから作った5件をまとめるID
  pattern      PostPattern
  theme        String
  hook         String
  body         String
  continuation String[]
  ctaType      String      // follow | reply | save | profile
  ctaStrength  String      // 小 | 中
  ctaText      String
  emphasisNote String?
  checks       Json?       // 投稿前チェックの結果
  isMadeWithAi Boolean     @default(false)
  status       DraftStatus @default(draft)
  sourceReportId String?   // 改善レポートから作ったとき
  sourceResearchId String? // 競合分析から引き継いだとき
  schedule     ScheduledPost?
}

model ScheduledPost {
  id            String         @id @default(cuid())
  draftId       String         @unique
  runAt         DateTime       // UTC
  status        ScheduleStatus @default(scheduled)
  attempts      Int            @default(0)
  nextAttemptAt DateTime?
  lockedAt      DateTime?
  lastError     String?
  errorKind     String?        // rate_limit | token | permission | transient | validation
  containerIds  Json?          // [parent, cont1, ...] 再試行で同じIDを使い回す
  mediaIds      Json?          // 公開後のmedia_id（親と続き）
  @@index([status, runAt])
}

model OwnPost {
  id            String   @id @default(cuid())
  accountId     String
  mediaId       String   @unique
  text          String?
  permalink     String?
  postedAt      DateTime
  pattern       PostPattern?
  patternSource String?  // ai | user | schedule
  fromSchedule  Boolean  @default(false)
  metrics       OwnPostMetric[]
}

model OwnPostMetric {
  id        String   @id @default(cuid())
  postId    String
  capturedAt DateTime @default(now())
  checkpoint String?  // h1 | h24 | d7 | daily
  views     Int  @default(0)
  likes     Int  @default(0)
  replies   Int  @default(0)
  reposts   Int  @default(0)
  quotes    Int  @default(0)
  shares    Int  @default(0)
  @@index([postId, capturedAt])
}

model AccountDailyMetric {
  id             String   @id @default(cuid())
  accountId      String
  date           DateTime @db.Date   // ユーザーのタイムゾーンでの日付
  followersCount Int?
  views          Int?
  likes          Int?
  replies        Int?
  reposts        Int?
  quotes         Int?
  clicks         Int?
  @@unique([accountId, date])
}

model ImprovementReport {
  id           String   @id @default(cuid())
  userId       String
  periodStart  DateTime
  periodEnd    DateTime
  summary      String
  content      Json     // wins, losses, improvements, next_week_plan, borrow_gap_review
  metricsInput Json     // AIに渡した計算済みの数字（再現と監査のため）
  trigger      String   // weekly | manual
  createdAt    DateTime @default(now())
}

model Notification { id String @id @default(cuid()) userId String kind String message String readAt DateTime? createdAt DateTime @default(now()) }
model AiUsage      { id String @id @default(cuid()) userId String date DateTime @db.Date count Int @default(0) @@unique([userId, date]) }
model DeletionRequest { id String @id @default(cuid()) threadsUserId String confirmationCode String @unique status String createdAt DateTime @default(now()) }
```

---

## 5. 画面一覧（第9章との対応）

| # | パス | 内容 |
|---|---|---|
| 1 | `/login` | Threadsでログイン、権限の説明、取得モードと審査状況の表示 |
| 2 | `/onboarding/concept` | コンセプトの設定 |
| 3 | `/dashboard` | 今週の予約、直近の指標、最新の改善案、やることリスト |
| 4 | `/research` → `/new` → `/[id]/candidates` → `/[id]/analysis` → `/[id]/compare` | 競合分析。分析の表は9列の順番どおり。5アカウント未満では横断比較に進めない |
| 5 | `/drafts/new` → `/drafts/batch/[id]` | 5パターンのカード（太くした要素のバッジ・文字数・チェック結果）→ 編集 → 予約 |
| 6 | `/schedule?view=calendar\|list` | パターンごとの色分け、週の偏り、再実行・取り消し |
| 7 | `/insights/{overview,patterns,hooks,timing,posts}` | 自分の投稿の分析 |
| 8 | `/reports`, `/reports/[id]` | 改善レポート（「この案で投稿を作る」ボタン） |
| 9 | `/settings` | 連携の解除・再連携、タイムゾーン、通知、学習モード／時短モード、書き出し・削除 |
| — | `/privacy`, `/terms` | 審査で必要なページ |

---

## 6. 予約投稿の流れ（M2の中心）

```
[QStash の遅延メッセージ（予約時刻）または15分ごとの見回り]
 UPDATE ScheduledPost SET status='publishing', lockedAt=now()
   WHERE id IN (SELECT id … WHERE status='scheduled' AND runAt<=now()
                AND (nextAttemptAt IS NULL OR nextAttemptAt<=now())
                FOR UPDATE SKIP LOCKED LIMIT 10)
   RETURNING *                         ← 1行ずつ取り合うので、二重には処理されない
 → threads_publishing_limit（投稿と返信の残り枠）
 → 親のコンテナ: containerIds[0] がなければ作成してすぐDBに保存
 → status=FINISHED を確認（テキストは約30秒待つ。最大5分）
 → threads_publish(creation_id)       ← 同じIDなら公開し直しても二重にならない
 → mediaIds[0] を保存 → 続きを reply_to_id を付けて順番に投稿（各段もDBに保存）
 → published。PostDraft と OwnPost を更新

 失敗したとき: 一時的なエラーなら attempts+1、nextAttemptAt=今+(2,5,15分) で scheduled に戻す（最大3回）
             トークン・権限のエラーは、すぐ failed にして needsReauth=true と通知
 lockedAt から10分たっても publishing のまま → 止まったものとして回収する
```

---

## 7. M1 作業リスト

1. Next.js 15（App Router）＋ TypeScript ＋ Tailwind ＋ shadcn/ui を作成。ESLint、Prettier、Vitest、Playwright を入れる
2. `docker-compose.yml`（Postgres）、Prisma のスキーマ（全モデル）、最初のマイグレーション、seed
3. `.env.example`（`DATABASE_URL`, `THREADS_APP_ID`, `THREADS_APP_SECRET`, `THREADS_REDIRECT_URI`, `THREADS_API_BASE`, `THREADS_API_MODE`, `TOKEN_ENC_KEY`, `SESSION_SECRET`, `ANTHROPIC_API_KEY`, `AI_MODEL=claude-sonnet-5-5`, `AI_PROVIDER`, `QSTASH_*`, `CRON_SECRET`）
4. `lib/crypto.ts`（AES-256-GCM、鍵の長さを検証）＋ 単体テスト
5. Threads API クライアント（real / mock）、エラーの分類（上限超え／トークン切れ／権限不足／一時的エラー）、ログからトークンを伏せる処理
6. OAuth: `/api/auth/threads/login`（state を cookie に保存）→ `callback`（コード交換 → 長期トークン → `/me` → User と ThreadsAccount を upsert）→ セッション発行
7. トークン更新ジョブ `/api/jobs/refresh-tokens`（24時間以上経過かつ期限の10日前に更新。失敗したら needsReauth と通知）
8. 認可解除・データ削除のコールバック（signed_request の HMAC-SHA256 を検証、確認コードを返す、ステータスを確認するページ）
9. アプリの枠（サイドバー・下部ナビ）、デザイントークン（白／コーラルレッド／水色）、`PatternPill`、`POST_PATTERNS` 定数
10. コンセプト設定の画面 ＋ プロフィール表示（ダッシュボードの最小版）
11. `/privacy`、`/terms` の雛形
12. README（初版）、受け入れ基準のセルフチェック → コミット

完了の目安: モックモードで「ログイン → コンセプト設定 → プロフィール表示」が E2E で通ること。実際のアカウントでの確認は、Metaアプリの情報をもらってから行う。

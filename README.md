# Threads運用アシスタント

個人事業主・小規模ビジネスのThreads運用者向けのWebアプリです。次の3つの機能を、1つのループとして回せるようにします。

- **A. 競合分析**: 反応が取れている投稿を集め、競合分析シートと同じ観点で分析し、横断比較まで行う
- **B. 投稿案の作成と予約**: 「5つの投稿パターン」の投稿案をAIで作り、編集し、予約投稿する
- **C. 自分の投稿分析**: 自分の投稿データを分析し、改善案を出す

> データの取得には **公式 Threads API とユーザーの手入力だけ** を使います。非公式のスクレイピングは行いません。

## 進み具合

| # | 内容 | 状態 |
|---|---|---|
| M1 | 土台: DB、Threads OAuth、トークンの暗号化保存と自動更新、コンセプト設定 | ✅ |
| M2 | 機能B: 5パターンの投稿案、チェック、予約、自動公開 | ✅ 完了 |
| M3 | 機能C: 過去投稿・インサイトの取り込み、分析画面、改善レポート | ✅ 完了 |
| M4 | 機能A: 手入力モードの競合分析、横断比較、CSV/xlsx書き出し | ✅ 完了 |
| M5 | 機能A: APIモード（キーワード検索・プロフィール取得）、キャッシュ、上限管理 | ✅ 完了（実APIは審査後に確認） |
| M6 | つなぎ込み（ループの追跡・返信の分析）、審査用の資料、E2Eテスト | ✅ 完了 |

設計の詳細は [`docs/implementation-plan.md`](docs/implementation-plan.md) にあります（公式ドキュメントとの差分もここに記載）。

## 技術スタック

Next.js 15（App Router）／ TypeScript ／ Tailwind CSS v4 ＋ shadcn/ui 方式のコンポーネント ／ PostgreSQL ＋ Prisma 6 ／ Upstash QStash（ジョブ）／ Anthropic Claude API ／ Vitest ＋ Playwright

---

## ローカルでの起動

前提: Node.js 20 以上、PostgreSQL 16（または Docker）

```bash
npm install
```

```bash
cp .env.example .env
```

`.env` の `TOKEN_ENC_KEY` と `SESSION_SECRET` に、それぞれ次のコマンドの出力を設定します。

```bash
openssl rand -base64 32
```

DBを起動します（Docker を使う場合）。

```bash
docker compose up -d db
```

```bash
npm run db:migrate
```

```bash
npm run dev
```

http://localhost:3000 を開きます。`THREADS_API_MODE="mock"` のままなら、Metaアプリなしでデモアカウントとしてログインできます。

### テスト

単体・結合テスト（Vitest）は、テスト用DB `threads_assistant_test` を使います（テストのたびにデータを空にするため、開発用DBとは分けています）。

```bash
createdb threads_assistant_test
```

```bash
npm run db:test:prepare
```

```bash
npm test
```

E2Eテスト（Playwright）は、モックモードでアプリをビルド・起動して、PC とスマホの画面幅で実行します。

```bash
npm run test:e2e
```

テスト用DBの接続先は `TEST_DATABASE_URL` で変えられます。

E2Eテストのときだけ、モックの状態を空に戻す `POST /api/test/reset-mock` が使えます。`THREADS_API_MODE=mock` かつ `E2E_TEST_HOOKS=1` のときしか動かず、それ以外は 404 を返します（本番では設定しないでください）。

---

## Metaアプリの作り方

1. https://developers.facebook.com/apps で **アプリを作成** → ユースケースで **「Threads APIにアクセス」** を選ぶ
2. **ユースケース → Threads API → 権限** で、次の権限を追加する（下の表）
3. **ユースケース → Threads API → 設定** で、次のURLを登録する
   - **コールバックURL（OAuthリダイレクトURI）**: `https://<あなたのドメイン>/api/auth/threads/callback`（ローカルは `http://localhost:3000/api/auth/threads/callback`。末尾のスラッシュの有無まで `THREADS_REDIRECT_URI` と完全に一致させる）
   - **認可解除コールバックURL**: `https://<あなたのドメイン>/api/meta/deauthorize`
   - **データ削除リクエストURL**: `https://<あなたのドメイン>/api/meta/data-deletion`
4. 同じ画面の **Threads App ID** と **Threads App secret** を、`.env` の `THREADS_APP_ID` と `THREADS_APP_SECRET` に設定する
5. **アプリの役割 → 役割 → メンバーを追加 → Threadsテスター** で自分のThreadsアカウントを招待し、Threadsアプリの **設定 → アカウント → ウェブサイトのアクセス許可 → 招待** で承認する
6. `.env` の `THREADS_API_MODE` を `"real"` にして起動し、「Threadsで連携」する

> Meta のOAuthリダイレクトには HTTPS が必要な場合があります。ローカルで実機を試すときは、ngrok などで HTTPS のURLを用意し、`APP_URL` と `THREADS_REDIRECT_URI` をそのURLにしてください。

### 必要な権限

| 権限 | 使い道 | 審査前（テスター）でできること |
|---|---|---|
| `threads_basic` | すべてのAPIで必須。プロフィールの表示 | ○ |
| `threads_content_publish` | 予約した投稿案の公開 | ○ テスターのアカウントだけ |
| `threads_manage_insights` | 自分の投稿・アカウントの指標の取得 | ○ |
| `threads_read_replies` | 自分の投稿への返信の取得（返信内容の分析） | ○ |
| `threads_manage_replies` | 続き（スレッド形式）の投稿、返信の上限の確認 | ○ |
| `threads_keyword_search` | キーワード検索（競合分析） | △ 自分の投稿しか検索できない |
| `threads_profile_discovery` | 競合の公開プロフィールと投稿の取得 | △ Metaの公式アカウントだけ |

審査で権限が通るまでは、競合分析を **manual（手入力）モード** で使います。

## 環境変数

| 変数 | 必須 | 説明 |
|---|---|---|
| `DATABASE_URL` | ○ | PostgreSQL の接続文字列（Neon は pooled 接続のURL） |
| `APP_URL` | ○ | アプリの公開URL（リダイレクトやデータ削除の確認URLに使う） |
| `THREADS_API_MODE` | ○ | `mock`（開発用）または `real` |
| `THREADS_API_BASE` / `THREADS_API_VERSION` | | 既定値は `https://graph.threads.com` と `v1.0` |
| `THREADS_AUTH_URL` | | 既定値は `https://threads.com/oauth/authorize` |
| `THREADS_APP_ID` / `THREADS_APP_SECRET` | real で必須 | Metaアプリの Threads App ID と App secret |
| `THREADS_REDIRECT_URI` | ○ | Metaに登録したコールバックURLと完全に一致させる |
| `THREADS_SCOPES` | | 連携時にお願いする権限（カンマ区切り） |
| `TOKEN_ENC_KEY` | ○ | アクセストークンを AES-256-GCM で暗号化する鍵（32バイト。base64 または 64文字の hex） |
| `SESSION_SECRET` | ○ | セッションcookieの署名鍵（32文字以上） |
| `CRON_SECRET` | | `/api/jobs/*` を手動で呼ぶときの Bearer トークン |
| `QSTASH_TOKEN` / `QSTASH_CURRENT_SIGNING_KEY` / `QSTASH_NEXT_SIGNING_KEY` | 本番で必須 | Upstash QStash（ジョブの起動と署名の検証） |
| `AI_PROVIDER` | | `mock`（開発用）または `anthropic` |
| `AI_MODEL` | | 既定値は `claude-sonnet-5-5` |
| `ANTHROPIC_API_KEY` | anthropic で必須 | Claude API のキー |
| `RESEND_API_KEY` / `EMAIL_FROM` | | 予約投稿の失敗などをメールでも知らせる（任意。未設定なら画面のお知らせだけ） |

AIの1日の利用回数の上限は、ユーザーごとに `User.aiDailyLimit`（既定値はDBの初期値）で決まります。

> 鍵やトークンをコードやログに書かないでください。`TOKEN_ENC_KEY` を変えると、保存済みのトークンは読めなくなります（全員の再連携が必要になります）。

## ジョブ

| ジョブ | エンドポイント | 頻度 |
|---|---|---|
| トークンの自動更新 | `POST /api/jobs/refresh-tokens` | 1日1回 |
| 予約投稿の公開 | `POST /api/jobs/publish` | 予約時刻（QStash の遅延メッセージ）＋ 15分ごとの見回り |
| 指標の取り込み（毎日） | `POST /api/jobs/sync-insights` | 1日1回。新しい投稿の取り込み、直近30日の投稿の指標、フォロワー数、未分類の投稿のパターン分け、期限切れのAPIキャッシュの削除 |
| 指標の取り込み（公開後） | `POST /api/jobs/sync-insights`（本文 `{"scope":"checkpoints"}`） | 1時間ごと。公開の1時間後・24時間後・7日後の指標を保存 |
| 改善レポート | `POST /api/jobs/weekly-report` | 週1回（月曜の朝） |

ジョブは何度呼んでも結果が同じになるように作っています。予約投稿は、同時に2つのジョブが動いても1回だけ公開されます（DBの行ロック `FOR UPDATE SKIP LOCKED`）。公開の途中で止まっても、作成済みのコンテナと公開済みの投稿は作り直さず、続きから再開します。

予約投稿の失敗時の動き:

| エラー | 動き |
|---|---|
| 一時的なエラー（Threads側の500など） | 2分・5分・15分あけて最大3回まで再試行。それでもだめなら「失敗」にして通知 |
| 投稿数の上限（24時間で250件） | 15分以上あけて再試行 |
| トークン切れ・権限なし | すぐ「失敗」にして通知し、再連携を促す |
| 本文の問題（500文字超えなど） | すぐ「失敗」にして通知 |
| コンテナの準備中 | 回数に数えず、1分後にもう一度 |

ローカルでは QStash の代わりに、`npm run jobs:dev` で公開ジョブ（1分ごと）、公開後の指標（1時間ごと）、毎日の取り込み、週1回のレポートを呼べます（`npm run dev` と別のターミナルで動かす）。公開ジョブを1回だけ動かすときは `npm run jobs:publish`。

### 指標についての注意

- 率（エンゲージメント率・返信率・拡散率）は、表示回数が100以上の投稿だけで計算します。合計の反応数 ÷ 合計の表示回数です。
- Threads の公式APIは、フォロワー数の過去の推移を返しません。毎日その時点の数を保存して、推移を作っています（連携した日から貯まります）。
- アカウント全体の「表示回数」は、公式APIではプロフィールの表示回数です。投稿の表示回数とは別物です。
- 返信数に、返信への返信は含まれません。表示回数とシェアは、公式で「開発中の指標」とされています。

認証には `Authorization: Bearer $CRON_SECRET` か、QStash の署名（`Upstash-Signature`）を使います。

### 本番（Vercel ＋ Neon ＋ QStash）

1. Neon でDBを作り、`DATABASE_URL` を設定 → `npm run db:deploy`
2. Vercel にデプロイし、環境変数を設定
3. Upstash のコンソールで、QStash のスケジュールを5つ作る
   - `POST https://<ドメイン>/api/jobs/refresh-tokens`、cron `17 3 * * *`（1日1回）
   - `POST https://<ドメイン>/api/jobs/publish`、cron `*/15 * * * *`（15分ごとの見回り）
   - `POST https://<ドメイン>/api/jobs/sync-insights`、cron `37 4 * * *`（毎日の取り込み）
   - `POST https://<ドメイン>/api/jobs/sync-insights`、本文 `{"scope":"checkpoints"}`、cron `7 * * * *`（公開後の指標）
   - `POST https://<ドメイン>/api/jobs/weekly-report`、cron `23 22 * * 0`（月曜 7:23 JST）
4. 予約した時刻ちょうどの公開は、アプリが QStash に遅延メッセージを送って行います（`QSTASH_TOKEN` が必要）。見回りは、その取りこぼし対策です

## 競合分析（手入力モード）

審査前でも使えるように、競合の情報は**ユーザーが手入力**します。アプリが Threads のページを読みに行くことはありません（非公式のスクレイピングはしません）。

1. `/research/new` で「競合の対象」と検索キーワードを決める（調べた日は自動で入る）
2. Threads のアプリでキーワードを検索し、アカウント名・フォロワー数・プロフィール文と、「反応が取れている投稿」の URL・本文・いいね数・返信数を入力する（数字は調べた日の時点のものとして、日付と一緒に保存）
3. 投稿ごとに分析する。時短モードは AI が下書きし、本人が直して保存する。学習モードは本人が全部書いてから「AIの見立て」と並べて比べる。どちらでも「なぜ最後まで読んだか」は本人だけが書く
4. 参考投稿のあるアカウントが **5つ以上** そろい、すべての分析が完成したら、横断比較（①共通点 ②違い ③借りる型 ④空いているところ）に進める。4項目それぞれに根拠の投稿を付けないと確定できない
5. 参考シートと同じ9列で、CSV（BOM付き UTF-8）と .xlsx（Google スプレッドシートで開ける。横断比較のシート付き）に書き出せる。確定した「借りる型」「空いているところ」は投稿案づくりに引き継がれる

投稿URLは `https://www.threads.com/@アカウント名/post/…`（threads.net も可）だけを受け付け、そのアカウントの投稿かどうかも確かめます。CSV では、表計算ソフトで数式として動かないよう `=` `+` `-` `@` で始まるセルの先頭に `'` を付けます。

## 競合分析（APIモード）

Metaの審査で `threads_keyword_search` と `threads_profile_discovery` が承認されたら使えます。承認されたかどうかはAPIから判定できないため、**設定 → 競合分析の取得モード** で本人が「API」に切り替えます（連携時に両方の権限を許可していないと選べません）。切り替えたあとに作った競合分析がAPIモードになります。

1. `/research/[id]/candidates` で「候補を集める」を押すと、キーワードごとに「人気（TOP）」と「新着（RECENT）」の両方で公開投稿を検索し、投稿者ごとにまとめる
2. 投稿の多い15アカウントまで、公開プロフィール（フォロワー数・自己紹介・直近7日の反応の合計）を取る。フォロワー100人未満・非公開のアカウントは取れないので、理由を表示する
3. 候補から **5つ以上** 選ぶ（手入力で足したアカウントも数に入る）。5つ未満では進めない
4. アカウントごとに「最近の投稿を取得」で最新25件を取り、反応が取れている投稿を選ぶ。**投稿ごとのいいね・返信の数は、公式APIでは他人の投稿について取れない**ため、Threadsで開いて見た数を入力する
5. そのあとの分析・横断比較・書き出しは、手入力モードとまったく同じ

上限とキャッシュ:

| API | 公式の上限（24時間） | アプリが止まる残り |
|---|---|---|
| キーワード検索 | 2,200回（0件の検索は数えない） | 50回 |
| プロフィール取得 | 1,000回 | 20回 |
| 投稿の取得 | 1,000回 | 20回 |

- 呼んだ回数をDB（`ApiQuotaLog`）に記録し、候補の画面に残りを表示する。公式に「残り」を返すAPIはないので、アプリ内で数えた回数です（ほかのアプリで同じアカウントを使っていると、実際の残りはもっと少ない）
- 残りが少なくなったら、APIを呼ぶ前に止めて画面で知らせる。Threads側で上限エラーが出たときも、手入力モードで続けるよう案内する
- 同じ検索・プロフィール・投稿の取得は、24時間キャッシュ（`ApiCache`）から返し、上限を使わない。取れなかった結果（フォロワー100人未満など）もキャッシュする
- 審査前は、検索しても自分の投稿しか返りません。そのときは「まだ審査が通っていない可能性」を画面で知らせる

## ループ（3つの機能のつながり）

ホームの「運用のループ」カードに、いまどこまで進んだかと、次にやることが出ます。

1. **A 競合分析**: 横断比較を確定すると、「借りる型」と「空いているところ」が投稿案づくりに引き継がれる
2. **B 投稿案・予約**: 引き継ぎを使って作った投稿案には、元の競合分析・改善レポートが記録される。予約から公開した投稿は、元の投稿案とつながる
3. **C 自分の投稿分析**: 投稿一覧に「競合分析から」「改善レポートから」と表示される。改善レポートでは、借りる型で作った投稿とそれ以外を数字で比べ、「試行済み／未試行」は実際の投稿から決める（AIには決めさせない）
4. **C → B**: 改善レポートの「この案で投稿を作る」から、次の投稿案を作ると一周

返信の分析（`threads_read_replies`）: 投稿一覧の「詳細・返信」から、その投稿への返信を（返信への返信も含めて）取得し、質問・まだ答えていない質問を数え、AIで内容をまとめられます。AIには返信の本文だけを渡し、アカウント名は渡しません。まとめから「このテーマで投稿案を作る」で、投稿案づくりに進めます。

## アプリ審査（App Review）の手順

他人のアカウントで使う場合や、競合の公開投稿を検索する場合は、Metaの審査が必要です。

1. `/privacy`（プライバシーポリシー）と `/terms`（利用規約）の雛形に、運営者情報を書き込んで公開する
2. Metaアプリの **設定 → ベーシック** に、プライバシーポリシーURL・利用規約URL・アプリアイコン・カテゴリを登録する
3. 認可解除コールバックURLとデータ削除リクエストURLが登録されていることを確認する
4. [`docs/app-review.md`](docs/app-review.md) の手順で、権限ごとの画面録画を撮る
5. **アプリレビュー → リクエスト** から、権限ごとに「使い道の説明」と「画面録画」を付けて申請する
6. 承認されたら、アプリを **公開（ライブ）** にする。競合分析は、設定の「競合分析の取得モード」を `API` に切り替える

## セキュリティ

- アクセストークンは AES-256-GCM で暗号化して保存します。画面・ログには出しません（APIのエラーメッセージもトークンを伏せて記録します）。
- OAuth では `state` を使って CSRF を防ぎます。
- 連携を解除するとトークンを削除します。Meta からのデータ削除リクエストは、署名を検証してから全データを削除し、確認コードを返します。

## ディレクトリ

```
prisma/            DBスキーマとマイグレーション
prompts/           AIのシステムプロンプト（実行時に読み込む。Vercel では next.config.ts で同梱）
src/app/           画面とAPIルート
src/lib/           ロジック（Threads API、暗号化、パターン定義、計算式など）
src/server/        Server Actions
tests/unit         単体テスト（Vitest）
tests/integration  DBを使う結合テスト（Vitest）
tests/e2e          E2Eテスト（Playwright）
docs/              仕様書（spec.md）、実装計画、審査の手順書
```

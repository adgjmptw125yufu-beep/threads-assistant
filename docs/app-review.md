# アプリ審査（App Review）用 画面録画の手順書

> 下書き（M1時点）。各機能を作り終えたマイルストーンで追記し、M6で完成させる。

## 共通の準備

- 本番と同じURL（HTTPS）で、`THREADS_API_MODE=real` にしたアプリを使う
- 録画は英語の字幕か説明を付ける（Metaの審査担当が読めるように）
- 1つの権限につき1本、「ログイン → 権限を使う画面 → 結果」まで、途切れずに撮る
- 審査用のテストアカウント（Threadsテスター）と、そのログイン手順を申請フォームに書く

## 権限ごとの録画

| 権限 | 画面 | 撮る操作 | 説明文の例 |
|---|---|---|---|
| `threads_basic` | `/login` → `/dashboard` | 「Threadsで連携」→ 認可画面で許可 → ホームにプロフィール（名前・ユーザー名・自己紹介）が出る | We use threads_basic to show the connected user's profile on the dashboard. |
| `threads_content_publish` | `/drafts` → `/schedule`（M2） | 投稿案を承認 → 日時を指定して予約 → 予約時刻に公開され、Threadsアプリで投稿を確認 | The user approves an AI-assisted draft and schedules it; we publish it at the scheduled time on the user's behalf. |
| `threads_manage_insights` | `/insights`、`/insights/posts` | 「今すぐ取り込む」を押し、投稿ごとの表示回数・いいね・返信などと、フォロワー数の推移が出る | We show the user's own post and account insights so they can improve their posts. |
| `threads_read_replies` | `/insights/posts`（返信の一覧は未実装。M6で録画前に追加） | 投稿の詳細で、返信の一覧と傾向が出る | We read replies to the user's own posts to summarize what readers responded to. |
| `threads_manage_replies` | `/schedule`（M2） | 「続き」付きの投稿を予約 → 親投稿の公開後に、続きが返信として投稿される | We publish the continuation of a thread as a reply to the user's own post. |
| `threads_keyword_search` | `/settings`（取得モードをAPI）→ `/research/new` → `/research/[id]/candidates` | キーワードを入力 → 「候補を集める」→ 公開投稿の検索結果から候補アカウントの一覧が出る | The user searches public posts by keyword to find competitor accounts for analysis. |
| `threads_profile_discovery` | `/research/[id]/candidates` → `/research/[id]` | 候補にフォロワー数・自己紹介が出る → 5つ選ぶ → 「最近の投稿を取得」で投稿が出る → 参考投稿に選ぶ | We look up public profiles and recent posts of competitor accounts the user selected. |

## データの扱いの説明（申請フォーム用）

- 取得したデータは、その利用者本人の分析と投稿にだけ使い、第三者に販売・共有しない
- 投稿案や分析の作成のため、必要な範囲の文章を Anthropic の Claude API に送る
- アクセストークンは暗号化して保存する
- 連携解除・データ削除は、設定画面と Meta のコールバックの両方で受け付ける

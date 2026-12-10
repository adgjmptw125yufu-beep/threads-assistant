# アプリ審査（App Review）の申請資料

Metaのアプリ審査で、権限ごとに「どの画面で・何のために使うか」を説明するための資料です。
申請の全体の流れ（ビジネス認証・本番公開・申請フォーム）は README の「アプリ審査の手順」を見てください。

## 申請する権限と、審査が要るかどうか

| 権限 | 審査 | ひとことで |
|---|---|---|
| `threads_basic` | 他人に使ってもらうなら必要 | プロフィールの表示（すべてのAPIで必須） |
| `threads_content_publish` | 同上 | 予約した投稿の公開 |
| `threads_manage_insights` | 同上 | 自分の投稿・アカウントの指標 |
| `threads_read_replies` | 同上 | 自分の投稿への返信を読んで分析 |
| `threads_manage_replies` | 同上 | 続き（スレッド形式）の投稿、返信の枠の確認 |
| `threads_keyword_search` | **自分で使うだけでも必要**（審査前は自分の投稿しか検索できない） | 競合を探すためのキーワード検索 |
| `threads_profile_discovery` | **自分で使うだけでも必要**（審査前はMetaの公式アカウントだけ） | 競合の公開プロフィールと最近の投稿 |

自分（Threadsテスター）だけで使う場合は、上の5つは審査なしで使えます。審査が必要なのは、競合分析のAPIモードを使うときと、他の人にアプリを使ってもらうときです。

## 録画の前の準備

- 本番と同じURL（HTTPS）で、`THREADS_API_MODE=real`・`AI_PROVIDER=anthropic` にしたアプリを使う
- 審査担当が読めるよう、録画に英語の字幕（または画面上の注記）を付ける。下の「英語の説明」をそのまま使える
- 1つの権限につき1本。「ログイン → 権限を使う画面 → 結果が出る」まで、途切れずに撮る（1〜3分）
- 録画の最初に、ブラウザのアドレスバー（本番URL）が見えるようにする
- 審査担当がログインできるよう、Threadsテスターに招待したテスト用アカウントを用意し、ログイン手順を申請フォームに書く
- 録画用のアカウントで、事前に投稿・返信がいくつかある状態にしておく（指標や返信の画面が空にならないように）

## 権限ごとの録画の手順

### threads_basic
1. `/login` を開き、「Threadsで連携」を押す
2. Threadsの認可画面で、アプリ名と権限の一覧が見える状態で「許可」
3. `/dashboard` にプロフィール（名前・ユーザー名・自己紹介・アイコン）が出る

英語の説明: *We use threads_basic to log the user in with Threads and show their own profile (name, username, bio, picture) on the dashboard.*

### threads_content_publish
1. `/drafts/new` でテーマを入れて「投稿案を作る」→ 5つの投稿案が出る
2. 1つを開いて編集し、「予約する」で数分後の日時を指定
3. `/schedule` に予約が出る → 時刻が来て「公開済み」になる
4. Threadsのアプリ（またはWeb）で、その投稿が公開されていることを見せる

英語の説明: *The user writes and approves a post draft, then schedules it. At the scheduled time, our server publishes it to the user's own Threads account. Nothing is posted without the user's approval.*

### threads_manage_insights
1. `/insights` で「今すぐ取り込む」
2. 概要（表示回数・エンゲージメント率・フォロワー推移）→ パターン別 → 投稿一覧の数字が出る
3. `/reports` で改善レポートを作り、根拠の数字が出ることを見せる

英語の説明: *We read the insights of the user's own posts and account (views, likes, replies, reposts, quotes, followers) so the user can see which posts worked and get improvement ideas.*

### threads_read_replies
1. `/insights/posts` で投稿の「詳細・返信」を開く
2. 「返信を取得」→ 返信の一覧と、件数・質問・まだ答えていない質問が出る
3. 「AIでまとめる」→ 返信のテーマごとの件数と、次の投稿のテーマが出る

英語の説明: *We read replies to the user's own posts to count questions the user has not answered yet and to summarize what readers responded to. Replies are used only for this user's analysis.*

### threads_manage_replies
1. 500文字を超える投稿案で「続きに分ける」→ 続き付きで予約
2. 公開後、Threadsで、親投稿への返信として続きが投稿されていることを見せる

英語の説明: *When a post is longer than 500 characters, we publish the rest as replies to the user's own post (a thread).*

### threads_keyword_search
1. `/settings` で「競合分析の取得モード」を「API」にして保存
2. `/research/new` で対象とキーワードを入れて作成 → 「候補アカウントを選ぶ」
3. 「候補を集める」→ 公開投稿の検索結果から、投稿者ごとの候補アカウントの一覧が出る（API上限の残りも表示）

英語の説明: *The user enters keywords about their niche. We search public posts to find accounts in the same niche, so the user can study how successful posts are structured. Results are cached for 24 hours and the query limit is shown.*

### threads_profile_discovery
1. 候補アカウントに、フォロワー数・自己紹介・直近7日の反応が出ていることを見せる
2. 5つ選んで「選んだアカウントで進む」
3. アカウントの「最近の投稿を取得」→ 投稿の一覧 → 1つを「参考投稿にする」
4. 投稿ごとの分析 → 横断比較 → CSV/xlsx書き出しまで見せる

英語の説明: *For competitor accounts the user selected, we look up their public profile and recent public posts. The user analyzes the structure of those posts for their own content planning. We do not contact or post to those accounts.*

## データの扱いの説明（申請フォーム用）

- 取得したデータは、その利用者本人の分析と投稿にだけ使い、第三者に販売・共有しない
- アプリ自身は、取得したデータを外部のAIサービスに送らない。投稿案や分析には、アプリが作った依頼文を利用者が自分で claude.ai に貼り付けて使う（返信のまとめの依頼文には返信の本文だけを入れ、アカウント名は入れない）。※ `AI_PROVIDER=anthropic` で動かす場合は、同じ範囲の文章を Anthropic の Claude API に送る
- アクセストークンは AES-256-GCM で暗号化して保存する。ログにも出さない
- 検索・プロフィールの結果は24時間だけキャッシュし、毎日のジョブで期限切れを消す
- 連携解除・データ削除は、設定画面と Meta のコールバック（認可解除・データ削除リクエスト）の両方で受け付ける
- 非公式のスクレイピングは行わない。データの取得は公式 Threads API と、ユーザーの手入力だけ

## 申請前のチェックリスト

- [ ] 本番URLで動いている（HTTPS）
- [ ] プライバシーポリシー（`/privacy`）・利用規約（`/terms`）に運営者情報が入っている
- [ ] Metaアプリの「ベーシック」に、プライバシーポリシーURL・利用規約URL・アイコン・カテゴリが入っている
- [ ] 認可解除コールバックURL・データ削除リクエストURLが登録されている
- [ ] ビジネス認証が完了している（`threads_keyword_search`・`threads_profile_discovery` の高度なアクセスに必要）
- [ ] 権限ごとの録画（上の7本）と英語の説明
- [ ] テスト用アカウントとログイン手順

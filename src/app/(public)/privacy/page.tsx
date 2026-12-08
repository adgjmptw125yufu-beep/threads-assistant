export const metadata = { title: "プライバシーポリシー | Threads運用アシスタント" };

/** 雛形。公開前に、運営者情報と連絡先を記入し、専門家の確認を受けること。 */
export default function PrivacyPage() {
  return (
    <article className="prose-sm max-w-none space-y-5 text-sm leading-7">
      <h1 className="text-2xl font-bold">プライバシーポリシー</h1>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-warning">
        ※ 雛形です。公開前に運営者名・連絡先・施行日を記入し、内容を確認してください。
      </p>
      <section>
        <h2 className="text-lg font-semibold">1. 取得する情報</h2>
        <ul className="list-disc pl-5">
          <li>Threadsのプロフィール情報（ユーザーID、ユーザー名、表示名、プロフィール画像、自己紹介）</li>
          <li>Threads APIのアクセストークン（暗号化して保存）</li>
          <li>あなたの投稿・返信と、その指標（表示回数、いいね、返信、再投稿、引用、シェア、フォロワー数など）</li>
          <li>アプリ内で入力した内容（発信コンセプト、競合分析、投稿案、予約）</li>
          <li>競合分析で取得・入力した公開プロフィールと公開投稿の情報</li>
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-semibold">2. 利用目的</h2>
        <p>競合分析、投稿案の作成、予約投稿の公開、投稿の分析と改善案の作成のためだけに利用します。広告やほかの目的には使いません。</p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">3. 第三者への提供・外部サービス</h2>
        <p>
          投稿案・分析・改善案の作成のため、必要な範囲の文章と数値をAIサービス（Anthropic社のClaude API）に送信します。
          法令に基づく場合を除き、これ以外に第三者へ提供しません。
        </p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">4. 保存と安全管理</h2>
        <p>アクセストークンは AES-256-GCM で暗号化して保存し、画面やログに表示しません。</p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">5. 連携解除とデータの削除</h2>
        <p>
          設定画面から、いつでも連携を解除し、すべてのデータを削除できます。Threads（Meta）の設定でアプリを削除した場合も、
          Metaからの通知を受けてデータを削除します。削除の状況は、発行される確認コードで確認できます。
        </p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">6. お問い合わせ</h2>
        <p>運営者: （記入してください） ／ 連絡先: （記入してください）</p>
      </section>
    </article>
  );
}

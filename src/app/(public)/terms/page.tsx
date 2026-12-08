export const metadata = { title: "利用規約 | Threads運用アシスタント" };

/** 雛形。公開前に、運営者情報を記入し、専門家の確認を受けること。 */
export default function TermsPage() {
  return (
    <article className="max-w-none space-y-5 text-sm leading-7">
      <h1 className="text-2xl font-bold">利用規約</h1>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-warning">
        ※ 雛形です。公開前に運営者名・準拠法・施行日などを記入し、内容を確認してください。
      </p>
      <section>
        <h2 className="text-lg font-semibold">第1条（適用）</h2>
        <p>本規約は、本サービス「Threads運用アシスタント」の利用に関する条件を定めます。</p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">第2条（Threadsの規約の遵守）</h2>
        <p>利用者は、Threads・Metaの利用規約とコミュニティガイドラインを守って本サービスを利用するものとします。</p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">第3条（投稿内容の責任）</h2>
        <p>
          AIが作成した投稿案は下書きです。公開する内容は利用者が確認・承認するものとし、その内容の責任は利用者が負います。
          健康・お金・効果などについて、誤解を招く表現をしないよう注意してください。
        </p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">第4条（禁止事項）</h2>
        <ul className="list-disc pl-5">
          <li>他人へのなりすまし、スパム、権利の侵害</li>
          <li>本サービスや Threads API への不正なアクセス、過度な負荷をかける行為</li>
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-semibold">第5条（免責）</h2>
        <p>Threads APIの仕様変更・障害などにより、予約投稿やデータ取得ができない場合があります。</p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">第6条（規約の変更）</h2>
        <p>必要に応じて本規約を変更することがあります。重要な変更は画面上でお知らせします。</p>
      </section>
    </article>
  );
}

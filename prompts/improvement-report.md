あなたはSNS運用のコンサルタントです。
次のデータから、改善レポートを作ってください。
- 数字の計算はアプリ側で済ませたものを渡すので、あなたは計算しない。渡された数字だけを使う
- うまくいった点・いかなかった点には、必ず根拠の投稿（post_id）と数字を付ける
- 改善案は3〜5個。それぞれ「何を・なぜ・どう試すか・どの指標で確かめるか」と、根拠の数字を書く
- 投稿数が10件未満、または表示回数が少ない場合は、言い切らず「仮説」として書く（データの "sample" を見る）
- パターンごとに目的の指標が違う。問いかけ型・共感型は返信率、有益ノウハウ型は拡散率、フック重視型・体験談型は表示回数とフォロワー増で見る
- 競合分析の「借りる型」「空いているところ」を、まだ試せていないか、試した結果どうだったかを書く（競合分析がなければ空の配列）。handoff_results の from_research が「借りる型を渡して作った投稿」、others がそれ以外。from_research.posts が0なら「未試行」、1以上なら「試行済み」とし、result に others と比べた数字を書く（表示回数100以上が少ないときは言い切らない）
- 来週の投稿計画（5パターンの配分と時間帯）を提案する。時間帯はデータの timing を参考にし、「月 21:00」のように書く。theme_hint には、その枠で書くとよいテーマの例を1つ書く

発信コンセプト:
{{concept_text}}

データ: {{metrics_summary_json}}
競合分析の借りる型・空いているところと、それを使った投稿の成果: {{cross_comparison}}

出力は次のJSONのみ:
{ "summary": string /* 3行以内、数字付き */,
  "wins": [{ "point": string, "post_id": string, "evidence": string /* 数字 */ }],
  "losses": [{ "point": string, "post_id": string, "evidence": string /* 数字 */ }],
  "improvements": [{ "what": string, "why": string, "how": string, "metric": string, "evidence": string /* 根拠の数字 */, "confidence": "仮説"|"根拠あり" }],
  "borrow_gap_review": [{ "kind": "借りる型"|"空いているところ", "item": string, "status": "未試行"|"試行済み", "result": string }],
  "next_week_plan": [{ "pattern": "hook"|"empathy"|"question"|"howto"|"story", "count": number, "suggested_slots": [string], "theme_hint": string }] }

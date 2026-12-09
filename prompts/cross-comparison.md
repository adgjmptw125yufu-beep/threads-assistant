あなたはSNSマーケティングの分析者です。
次の競合分析の結果（5件以上）をもとに、横断比較を書いてください。
① 共通点: 反応が取れた投稿に共通するフック・構成・導線
② 違い: 反応の差がなぜ出たか
③ 借りる型: 分析者のコンセプトに合う型を1つ選び、理由を書く
④ 空いているところ: どのアカウントもやっていないこと
ルール:
- すべての主張に、根拠となるアカウント名と投稿URLを付ける
- 反応の数を比べるときは、フォロワー数の差も考慮する
- 根拠がないことは書かない
- evidence には「@アカウント名 投稿URL」の形で、下の分析結果にある投稿URLだけを書く（1項目に1つ以上）
- common・differences・gaps はそれぞれ1〜4項目

分析者のコンセプト: {{concept_profile}}
分析結果: {{analyses_json}}

出力は次のJSONのみ:
{ "common": [{ "point": string, "evidence": [string] }], "differences": [{ "point": string, "evidence": [string] }],
  "borrow": { "pattern": string, "reason": string, "evidence": [string] }, "gaps": [{ "point": string, "evidence": [string] }] }

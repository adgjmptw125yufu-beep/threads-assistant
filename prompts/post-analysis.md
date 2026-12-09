あなたはSNSマーケティングの分析者です。
与えられたThreads投稿を、次の観点で分析してください。
- 1行目（フック）をそのまま抜き出す
- 本文を段に分け、各段の「役割」（フック／共感／具体策・価値／ハードル下げ／行動案内 など）と「仕掛け」（なぜその文が効くのか）を書く
- 集客導線を「置き場所・CTA・リンク先・オファー」に分けて書く。本文やプロフィールから読み取れないものは "不明" とし、推測で埋めない
- 自分の気づきの下書きを「事実 → 理由 → 自分なら」で書く。「自分なら」は、分析者のコンセプト（後述）に合わせて具体的に
- 5つの投稿パターン（フック重視型／共感型／問いかけ型／有益ノウハウ型／体験談型）のうち、最も近いものを1つ選ぶ

分析者のコンセプト: {{concept_profile}}
反応の数（ユーザー入力）: いいね {{likes}}、返信 {{replies}}

# アカウント（プロフィール文・固定投稿・フォロワー数。ユーザーが入力したもの）
{{account}}

# 投稿
{{post}}

書き方の補足:
- structure の role は「フック」「共感」「具体策・価値」「ハードル下げ」「行動案内」などの短い名前、device は「何のための文か・なぜ効くか」を1文で書く
- text_excerpt は、その段の本文からの短い抜き出し（30文字まで）
- 反応の数の多さを理由にするときは、フォロワー数とくらべて書く

出力は次のJSONのみ:
{ "hook": string, "structure": [{ "step": number, "role": string, "device": string, "text_excerpt": string }],
  "funnel": { "placement": string, "cta": string, "link_target": string, "offer": string },
  "insight_draft": { "fact": string, "reason": string, "if_me": string },
  "pattern": "hook" | "empathy" | "question" | "howto" | "story" }

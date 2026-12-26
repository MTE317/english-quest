# 盾・サブ装備と総合チェック

基準：#274反映後の `8bab01b`。本番・マージ・ユーザーの実セーブに変更なし。仕様は [盾・サブ装備](../../../docs/specs/shield-offhand.md)、新規開始・互換・廃止済み要素の区別は[仕様索引](../../../docs/specs/README.md)。

## 実装・回帰

- [自動テスト](../../tests/shield-offhand.test.js)：16武器種×盾と二刀流の可否、片手の持ち替え・転職・両手への切替、保存・UID・初期装備と補償の不変、実戦で追加攻撃しないこと、DEF/SPD/RES、100基準で80/115/110/95/20の相性、工房・売却・分解。盾36定義、専用7レシピ、全職の適性、素材の公開配置を検査。
- Chromium [320・390px](browser-results.jsonl)：町の工房で専用盾を制作、強化・分解の画面で固定相性を表示、パーティーで比較・装備、再読み込み後に外して所持品へ戻ることを確認。追加の [#274回帰試験](audit-regression-browser.jsonl) は旧来の起動・10問クイズ・ギルド生息情報の購入と再読込。
- 専用7点のうち、07の巨人の心臓石は既存レア枠、残り6点の直接素材は各ボスの2個確定枠を利用（レシピ3個）。同段階の既存エッセンスと工房Lvが別途必要。通常敵・ボスの装備の抽選確率、他レシピ、敵の攻撃属性は変更していない。
- 総合チェックに合わせ、データ案内から旧4人・14職・Rランク・会費・派生製作等の説明を除去。仕様索引へ現行ルールを集約。旧セーブの読み込みと互換処理、および旧検証の履歴は残した。

## 結果

- 自動テスト **1,041/1,041**、ブラウザーモジュール104件のリンク成功。Chromium両幅で新規盾操作と #274 の回帰試験成功、HTTPエラー・実行例外なし。
- 固定戦力は **2,700遠征**。踏破は各540回で大剣508、二刀流508、小盾508、盾509、大盾510。踏破時は二刀流が平均71.35問、3種の盾が72.91〜73.35問。全体で約94%に収まり、盾必須や大盾一択を示す差は出ていない。MAP4だけを見ると盾で勝率はわずかに上がる一方、平均問数は約4〜5問増えた。現行値を暫定維持。
- 取得制約付きの6試行は全て全45地点へ到達。盾使用時は44/45・45/45・44/45地点を踏破、盾を着けない時は44/45地点ずつ。盾使用時は3試行とも★1大盾を1個実際に制作し、その後に拾った盾も評価した。80%の試行では盾使用側の最終収支が低い。経路・戦闘数・購入・制作が分岐するうえ同条件1回なので、盾の費用だけで説明しない。特化盾の取得頻度や全員装備の精密調整は[残件](../../../docs/specs/OPEN-ISSUES.md)。

## 測定条件

[固定戦力の全45地点比較](paired-expeditions.csv)：6人・AP予算100、地域ごとにLv6/12/18/24/28、★1/2/3/5/6、+0コモン、同じ敵・正答の乱数種で、騎士1人の手元だけを大剣／二刀流／小盾／盾／大盾に変更。65/80/95%×4季節。武器要件を満たさない技能は既存判定で選べない。勝率は全試行、問数・残HP/MP・消耗品平均は踏破試行のみ。出発時の装備は計測用に与えている。大剣は1点、二刀流／盾は2点で、同★1点の費用は同じだが、余った予算を別枠に回した比較ではない。任意の賞金首・エリートは除外。属性特化7点は固定効果と供給を個別検査し、この表では汎用品の役割差を測る。

[取得制約のある通し試行](legal-progression.csv)：通常の進行・投資・素材取得を使う。同じ春の乱数で65/80/95%を各1回ずつ。片方だけ通し進行で盾を拾ったら装備評価し、騎士の盾が空なら資源と蘇生費の余裕がある場合に★1大盾を制作する。ゴールド・素材・装備を試験の途中で付与しない。盾の同様の長期利用・全職編成・特化の持ち替え・実時間を保証する試験ではない。

## 再現

```sh
node --test game/tests/*.test.js
node --experimental-vm-modules --no-warnings scripts/check-game-modules.cjs
node game/verification/shield-offhand/compare.mjs
for flag in 0 1; do
  EQ_SHIELDS=$flag EQ_SAMPLES=1 EQ_SEASONS=spring \
    node game/verification/world-progression-v2/measure.mjs "/tmp/shield-legal-$flag.json"
done
node game/verification/shield-offhand/summarize-legal.mjs /tmp
PORT=8774 node scripts/serve.cjs
# 別シェルから実行。playwright-core と Chromium の実行ファイルを用意。
CHROMIUM_PATH=/path/to/chromium node game/verification/shield-offhand/browser-smoke.cjs
BASE_URL=http://127.0.0.1:8774 CHROMIUM_PATH=/path/to/chromium \
  # 旧総合チェックは整理前の固定コミット f758c612ea9a08b510fdaea3ae1f8088a0193431 で実行
  node game/verification/comprehensive-audit/browser-smoke.cjs
```

Safari実機と効果音・音声込みのプレイ時間は未検証。

# ★1〜3テストプレイ前調整 STEP2 — 単戦スクリーニング

## 前提と位置づけ

- main `7e46d5560f79006a7930ad7df500403f71d165b4`（#1110統合）、STEP1 #1111 修正版 `e18b3eeef5a9c26c3c0731c5bf03ae74d8e3c37b`（tree `a434ca985f5e70dc22049e9233c33c97821b803b`）の本番データ。#1107 は競合・未マージのため未反映。統合後に変更された敵・編成を再計測する必要がある。
- 初期6職（戦士・騎士・盗賊・白魔道士・吟遊詩人・黒魔道士）、Lv5/15/25、各キャラ250AP×★を使用した合法な固定fixture、同★品質+0の推奨装備、魔石なし、毎戦全快、標準持込19個（HP5/MP7/治療3/蘇生3/その他1）。道具は店売りの実価格を引くが、比較用資金であり自然に買えることを意味しない。各戦の初期残量と実消費の台帳を照合。
- 実際に出現可能な通常・強敵の編成、固定戦、賞金首の御供を全列挙し、正の重みを持つ候補の実生成を照合。`screen` は全地点/階層別役割/地点別敵IDと役割/地点別役割と編成サイズ/固定戦/賞金首と御供数を覆う決定論的な代表抽出。各1シード。全1,593候補を全戦したわけではない。勝率は抽選比率に応じた遭遇勝率ではなく、代表編成の勝率。希少種は別抽選なので `rare` で各生息地点に強制追加した正常編成を1例ずつ測定し、撃破と逃走を別記録。
- `late` は初期に計測した敗北編成から役割別に消費量の多い6編成を選び、Lv10/20/30、品質+0、正答率80/90/100%で同じ戦闘seedを比較した**意図的な厳しい編成の再戦**。`quality1` は同じLv5/15/25・同じ装備IDの品質だけを+1に変更し80%で比較。正答率は確率で与えるため実際の正答率や戦況は乱数で変動し、1試行で効果の精密推定はしない。
- 検証高速化は既存 `champion-arena/memoize.mjs` を使用。キャッシュ有無で同一代表戦の全JSON値が一致することを確認。敵・戦闘・報酬・ゲーム設定には変更なし。STEP1の本番モジュールのURL表記一致のみ別コミットで修正。

## 網羅性

| ★ | 地点数 | 生成可能候補 | 代表編成 | 敵ID数 | 地点×敵ID |
|---|---:|---:|---:|---:|---:|
|1|7|771|48|43|64|
|2|7|276|61|39|52|
|3|10|546|106|56|73|
|計|24|1593|215|138 (★別合計)|189|

`game/tests/star13-encounter-coverage.test.js` は全候補と代表抽出のタグ集合一致、全seed一意、正の抽選重み、希少種生息地点の網羅を検査（成功）。

## 実測結果

| ★ | 役割 | 勝利/試行 | 勝利時 平均出題 | 勝利時 平均道具 | HP使切り (全試行) | 蘇生使切り (全試行) |
|---|---|---:|---:|---:|---:|---:|
|1|通常|26/26|10.6|0.5|0|0|
|1|強敵|6/9|13.5|0.0|1|3|
|1|中ボス|0/1|–|–|1|1|
|1|ボス|0/1|–|–|1|1|
|1|賞金首|0/11|–|–|6|11|
|2|通常|31/31|15.0|1.8|1|5|
|2|強敵|14/14|25.4|3.1|0|7|
|2|中ボス|1/1|33.0|7.0|1|0|
|2|ボス|0/2|–|–|0|2|
|2|賞金首|0/13|–|–|7|13|
|3|通常|42/42|14.6|2.0|2|9|
|3|強敵|16/22|31.6|6.2|8|19|
|3|中ボス|0/1|–|–|1|1|
|3|ボス|1/3|50.0|6.0|3|2|
|3|賞金首|1/38|66.0|8.0|29|37|

代表215戦・希少種11戦・上限Lv18戦・品質+1 6戦 = 計250戦、5,781問。禁止道具/残量台帳違反0、操作blocked 0、timeout 0。代表戦だけの実正答率 79.97% 。

| ★ | 希少種を含む戦闘勝利 | 希少種撃破 | 希少種逃走 |
|---|---:|---:|---:|
|1|3/3|2|1|
|2|4/4|2|2|
|3|4/4|0|4|

| ★ | 地点・対象 | 中央Lv+0 80% | 中央Lv+1 80% | 上限Lv+0 80% | 90% | 100% |
|---|---|---|---|---|---|---|
|1|map1_well / map1_well_keeper|敗 / 9個|敗 / 9個|勝 / 4個|勝 / 5個|勝 / 1個|
|1|map1_grassland / map1_bounty_almiraj|敗 / 9個|敗 / 8個|勝 / 8個|敗 / 8個|勝 / 8個|
|1|map1_old_road / map1_old_road_knight|敗 / 8個|敗 / 8個|敗 / 9個|敗 / 9個|勝 / 9個|
|1|map1_hill / map1_hill_crown_florula|敗 / 8個|敗 / 8個|勝 / 7個|勝 / 7個|勝 / 8個|
|2|map2_blue_crystal_cave / map2_bounty_gald|敗 / 8個|敗 / 8個|敗 / 8個|敗 / 8個|敗 / 6個|
|3|map1_valley / map1_bounty_grimgar|敗 / 8個|敗 / 8個|勝 / 8個|敗 / 8個|敗 / 8個|

※ 勝敗 / 使用道具数。各1試行、正答率による単調性は保証されない。

## 判断

- 通常戦は単戦の勝率だけで調整しない。★2〜3で蘇生使切りやHP使切りがあるため、連戦での消耗を優先して判断する。
- ★1の花冠のフロルラ・大鎌のカマバネは #1107 の調整対象と重なる。他に牙ゴブリンの編成（`map1_highway_fang_goblin`）を再検証。★3のサンドレイ・クラーヴ・コラルミュレ・ドリフトガルプも #1107 の編成変更対象。重複弱体化を避け、競合解消後の実測を優先。
- 井守のグラムは上限Lvで3/3勝へ改善。朽門の騎士はLv10でも80/90%敗北・100%で勝利、蘇生枯渇。賞金首 `map2_bounty_gald`（青晶洞窟）とグリムガル（谷）の代表編成も上限Lvで要再検証。賞金首には任意挑戦としての強さを残す。
- 希少種は逃走が仕様なので通常の勝率に混在させない。★3の4試行は全戦希少種逃走。適切な状態異常・弱点を利用する操作での再試行対象。
- 次STEP3は同一seed・4持込条件（9/19/20/20）＋帯終盤Lv・同★+0〜+1・現実的な魔石・途中帰還を含む全24地点の通し検証。特に蘇生が枯渇する通常/強敵編成とボス到達前の残量を確認。必要な変更は敵・御供・道具供給の要因を切り分けた上で限定調整。

敵データ・闘技場のデータは今回は変更しない。最終勝率を確定したものではなく、STEP3〜6の通し評価と複数seedが必要。

## 再現

Node 24。リポジトリルートから。新規出力ディレクトリに作成し、`--coverage screen`/`all`/`rare` を区別。CIの `Game Tests` に網羅性テストを追加。`--memo yes` なしでも同じ戦闘契約。

```sh
node --test game/tests/star13-encounter-coverage.test.js
for s in 1 2 3; do
 node game/verification/nightly-20261231/suite.mjs battle --out /tmp/eq-step2-run-$s --stars $s --runs 1 --seed star13-step2-20270101 --accuracy .8 --scope all --quality 0 --stones none --carry-profile standard --coverage screen --memo yes
done
cat /tmp/eq-step2-run-{1,2,3}/fixtures.jsonl >/tmp/eq-step2-fixture.jsonl
DRAWS=1 ACCURACIES=.8 MODE=matched QUALITY=0 STONES=none CARRY_PROFILE=standard SEED_SALT=star13-step2-20270101 ENCOUNTER_COVERAGE=rare FIXTURE_INPUT=/tmp/eq-step2-fixture.jsonl MEMO=1 OUT=/tmp/eq-step2-rares.jsonl node --import ./game/verification/champion-arena/memoize.mjs game/verification/phase-bf/native-comparison.mjs 1 2 3
DRAWS=1 ACCURACIES=.8,.9,1 MODE=matched QUALITY=0 STONES=none LEVEL_OFFSET=0 CARRY_PROFILE=standard SEED_SALT=star13-step2-20270101 ENCOUNTER_COVERAGE=screen ONLY_CASES=game/verification/star13-readiness/step2-evidence/late-selection.jsonl MEMO=1 OUT=/tmp/eq-step2-late.jsonl node --import ./game/verification/champion-arena/memoize.mjs game/verification/phase-bf/native-comparison.mjs 1 2 3
node game/verification/star13-readiness/quality-pair.mjs 1 /tmp/eq-step2-fixture.jsonl >/tmp/eq-step2-quality-fixture.jsonl
# accuracy 0.8 のみを抽出
python -c 'import json; print("\n".join(l.strip() for l in open("game/verification/star13-readiness/step2-evidence/late-selection.jsonl") if json.loads(l)["accuracy"]==0.8))' >/tmp/eq-step2-quality-selection.jsonl
DRAWS=1 ACCURACIES=.8 MODE=matched QUALITY=1 STONES=none CARRY_PROFILE=standard SEED_SALT=star13-step2-20270101 ENCOUNTER_COVERAGE=screen ONLY_CASES=/tmp/eq-step2-quality-selection.jsonl FIXTURE_INPUT=/tmp/eq-step2-quality-fixture.jsonl MEMO=1 OUT=/tmp/eq-step2-quality1.jsonl node --import ./game/verification/champion-arena/memoize.mjs game/verification/phase-bf/native-comparison.mjs 1 2 3
node game/verification/star13-readiness/summarize-step2.mjs /tmp/eq-step2-run-{1,2,3}/raw.jsonl /tmp/eq-step2-rares.jsonl /tmp/eq-step2-late.jsonl /tmp/eq-step2-quality1.jsonl
```

手元の計測では最初の一部を非キャッシュで実行し、同一ケースの再開時にキャッシュ使用。★3を途中から3シャードに分け、同一の固定fixtureで再開し、共通prefixはseed・内容の完全一致を確認して重複排除した。`screen` 選択自体は変更なし。個別試行の証跡は `step2-evidence/battles.csv`（各行のseed、役割、敵ID、出題数、道具消費・残量、勝敗）と `summary.jsonl`。

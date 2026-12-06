# 再現方法と測定の読み方

Node v24.22.3、Python 3、追加パッケージ不要。リポジトリルートから実行する。ここにあるスクリプトはゲームからimportされず、game/dataへ書き込まない。

```sh
node docs/design/enchant-essence-20261206/build.mjs
node docs/design/enchant-essence-20261206/rolls.mjs
node docs/design/enchant-essence-20261206/supply.mjs
node docs/design/enchant-essence-20261206/combat.mjs
node docs/design/enchant-essence-20261206/extra.mjs
node docs/design/enchant-essence-20261206/probes.mjs
python docs/design/enchant-essence-20261206/report.py
node --test docs/design/enchant-essence-20261206/verify.test.mjs
```

`build.mjs`は提案マスターと現行棚卸し、source-manifestを生成する。現行ソースが変わった際に安易にbuildを実行して基準ハッシュを更新せず、main/関連PRとの差分を先に点検すること。`verify.test.mjs`は最後に記録した入力ハッシュとの一致を確認する。

`source-manifest.json`は全data/・game/js/と主要sim、依存するDEX/武器設計案をSHA-256固定。基準コミットはproposalにも記載。PR #284は参考コード閲覧だけで本スクリプトの実行依存ではない。

## 測定の種類

| 測定 | 方法 | 限界 |
|---|---|---|
| 現行候補 | 現行candidates/uniqueCandidatesを実行 | 説明の存在だけで全戦闘経路を実装済みとしない |
| 旧/新抽選 | 現行rollSetと独立新案model | 現行と新案で候補・排他条件は異なる。比較seedは独立固定 |
| 初回確率 | 葉重みの総和から厳密計算 | 全再付与の1枠以上の確率とは異なる |
| エッセンス | 基本7,610,000セット、新案347条件。全レア/代表比較10万回、広い条件1万回 | 標準誤差を併記。希少な2効果同時の少数観測に注意 |
| 現行抽選比較 | 7レア×素材なし/炎×10万、計140万セット | 素材の選択候補は現行工房APIを使用 |
| 数値 | 559,020条件の式評価 | 上限前の単品値。集約CSVの平均は工房/強化121条件の等平均 |
| 固有 | 361×1000＋3代表×3方向付け×10万 | 361全部に全エッセンスを掛けた全条件ではない |
| 需給 | 実遭遇・実loot、45×4×256＝46,080遠征 | 全勝、賞金首受諾、討伐/逃走/全滅/時間/道順/解禁コストはモデル外 |
| 戦闘 | 現行エンジン312MAP初戦＋208圧力試験 | 未実装効果は反映しない。新完成形の勝率ではない |
| 全50職 | マージ済みDEX案の能力式・武器依存・基礎性能 | 行動順、適性倍率、全技能循環、取得費用は含まない |
| 上限/回復 | 別の解析式と実enemyStatusChance | 新しい戦闘実装の結合試験ではない |
| 無効部位 | 17効果×32seed×3位置＝1,632行動 | 同IDで強化した人工入力、攻撃/異常の陽性対照あり |

## 抽選列

`roll-probabilities.csv`のmeasurementで実験群を区別する。

- `all_slots_essences`: レア・5部位・全エッセンス。pAny/pTwoは優遇集合との一致、pExactはtarget。素材なしはSTRを仮の狙いとする。highTarget=any_preferred。
- `all_rarities`: 武器・全レア。pExact/pHighは炎攻撃強化。pAny/pTwoはそれぞれの優遇集合との一致、素材なしは炎攻撃強化1IDを狙いにする。highTarget=exact_target。
- pHighの高数値は基礎乱数q>=.8。倍率適用後の数値絶対閾値ではない。非数値効果を含む広い優遇集合のpHighは「乱数qの上位域」であり、非数値効果が強化される意味ではない。
- expectedRerolls=1/pExact、medianRerolls/p95Rerollsは独立試行の幾何分布。1回は最初の試行を含む。ゼロ観測は空欄、無限と断定しない。
- effect-distributionはID別の含有率。同系統のID率を足すと現行では同系統複数付与を数えるため、「系統が1つ以上付く確率」にはならない。新案は系統排他なので一致する。

## 供給モデル

同seedで現在の素材を抽選し、同じ結果に変更前/後の変換表を適用するため、変換先の差を乱数差で水増ししない。遭遇とlootは別RNG。通常/季節/エリート/固定ボス/賞金首の実処理を使用。大量装備ドロップは素材ドロップの変更を含まないため、素材側は現行のまま。エリート上限も現在の遠征ルールを使う。

季節ごと256回の平均・p05/中央値/p95・SE、1戦あたり、遠征あたり、長期換算、空在庫でのfloor生成数を分離。MAP平均は9地点・4季節の等重みであり、実際のプレイ頻度ではない。最良地点は4季節平均の比較で、1季節だけの最大ではない。

5素材を共有するエッセンス内では異名素材を合算する。既存在庫や端数を引き継ぐ長期換算と、空在庫から遠征1回で作れる整数個数は別指標。`battlesPerEssence=5/素材の1戦期待量`は長期比率で、最初の1個が出るまでの厳密な待ち時間ではない。

全素材の入手可能性は現在公開ノードのhabitatと報酬プロフィールから組み、実計測で取得量>0を確認。旧マップにだけ存在する素材は公開供給に含めない。公開レシピの不足はカタログ上の存在を理由に隠さない。

## 短時間の再現性確認

`EQ_OUTPUT`で結果CSV/JSONの出力先を変更できる。提案マスターは常にこの設計ディレクトリに同内容で生成する。`EQ_ROLL_N`、`EQ_SUPPLY_N`、`EQ_UNIQUE_N`、`EQ_EXTRA_N`は試行数を下げる開発用。推奨変換先は具体的素材IDで固定し、試行数に応じて勝手に変わらない。

```sh
EQ_OUTPUT=/tmp/eq-enchant-repro-a EQ_ROLL_N=2000 node docs/design/enchant-essence-20261206/rolls.mjs
EQ_OUTPUT=/tmp/eq-enchant-repro-a EQ_SUPPLY_N=8 node docs/design/enchant-essence-20261206/supply.mjs
EQ_OUTPUT=/tmp/eq-enchant-repro-a EQ_UNIQUE_N=10 EQ_EXTRA_N=2000 node docs/design/enchant-essence-20261206/extra.mjs
```

同じ条件で出力先だけbへ変えて実行し、ディレクトリ内のファイルをバイト比較する。公開resultsはデフォルトの本計測値のまま残す。縮小計測は本番の確率精度や希少効果を再評価する用途には使わない。

全5シミュレーションの縮小2回比較は `python docs/design/enchant-essence-20261206/reproduce.py` でも実行できる。最新main取込中に走っていた初回の比較は入力が途中で変わったため不一致となり破棄し、入力を固定した状態で再実行した。

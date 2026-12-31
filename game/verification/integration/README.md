# 敵・ジョブ改定後の総合検証

最初に実装PRの適用範囲を確認する。#1031 は敵能力・一部の編成と中ボスの修正まで。通常敵・強敵の技とパッシブ、個別の敵・ボス行動、ジョブの実行マスターと戦闘処理の反映をそれぞれ確認し、比較するコミットを固定する。設計資料や技能件数だけで実装済みと判断しない。850技能の状態では警告が出る。途中版は動作確認専用とする。

## 実行順

Node.js 22以上とGitを使う。リポジトリ直下から実行し、出力先には毎回未作成のディレクトリを指定する。実際のプレイヤー保存領域は使わない。

```sh
node --test game/tests/integration-matrix.test.js game/tests/public-release.test.js game/tests/enemy-profile-v1.test.js game/tests/fixed-public-battle-calculation.test.js
node game/verification/integration/run.mjs smoke ../eq-smoke
node game/verification/integration/run.mjs battle ../eq-battle 4
node game/verification/integration/run.mjs jobs ../eq-jobs6 1 6
node game/verification/integration/run.mjs jobs ../eq-paladin12 2 12 paladin
node game/verification/integration/run.mjs roles ../eq-stones 2
node game/verification/integration/run.mjs pressure ../eq-low 2
node game/verification/integration/run.mjs campaign ../eq-progress 220
```

| モード | 見るもの | 制限 |
|---|---|---|
| smoke | ★1・6・12で各区分最大1地点、正答率100・90・80%。別に新規セーブで90%の2遠征 | 動作確認のみ |
| battle | ★1〜12の全123地点。各抽選で通常階を順に1つ、固定戦と賞金首候補は各1回 | 最後の数は抽選回数。遭遇頻度・全編成網羅を意味しない |
| jobs | 抽選回数、★、任意の交代先IDを指定。既定の6職を対照に、役割別の枠を1人ずつ交代。ID省略で残り44職 | 解放済みを仮定する。早期解放の可否は判定しない。職別に推奨装備と習得技能も変わる |
| roles | 無石・物理・魔法・防御・回復・異常の魔石構成を比較 | 職構成は固定。枠ごとの優先順で本人Lvの容量まで装着 |
| pressure | Lv・AP・装備・魔石を合わせて下げた条件 | 個別要因の効果を断定しない |
| campaign | 新規6人で正答率3条件×乱数3系列。実際の出題・戦闘・報酬・買い物・AP・制作を追う | 最後の数は各系列の遠征上限。MAP20主ボス・遠征上限・戦闘上限を区別する |

単戦は各回全快、標準AI。基本条件はLv＝★×10−5、AP＝★×250、同★の品質+1を候補におまかせ装備。装備と魔石は人工配布。出発処理から現行の敵能力版・行動数を取得し、各地点の編成変更と中ボスの範囲制限を適用する。希少種の乱入や前戦の消耗は含めない。jobs・roles・pressure は各★・敵区分で最大2地点。強敵の抽選がない場合などは未観測のまま残す。

自然進行は公開版の単語教材、既定パーティー、追加効果なし、装備絞り込みなし（廃止済み）、共通の低コスト魔石を手持ちで制作する方針。1人1個まで。転職・闘技場・狙った装備や魔石の収集効率は別途確認する。正答は確率で与えるため、実際の学習者の所要時間は推定しない。

## 結果の扱い

1. `manifest.json` でコミット・教材・マスター件数と実行条件を確認する。エラーで中断した出力には `finished.json` がない。時間切れ・行動拒否、比較ペアの欠落・重複、敵編成のずれは先に原因を調べる。
2. `battle-summary.json` は★・実際の敵区分・構成・設定正答率別。n=0 は未観測。勝率は時間切れも含む全試行が分母。実正答率、出題数、ラウンド、消費MP、被ダメージ、戦闘不能回数を併記する。敵区分は賞金首、ボス、中ボス、強敵、通常の優先順。編成と乱数は `battles.jsonl`、技能・装備は `teams.jsonl` から追える。
3. まず通常戦の★1〜3で約90%、★4〜7で約70%という従来の目安と見比べる。人工編成の少数試行で合否を決めない。差が目立つ地点だけ追加抽選し、同じ敵と乱数で再現する。抽選回数を増やすと最初の試行も再出力されるため旧結果に追記しない。
4. `progress.json` と `campaign-*.jsonl` で未達を含め、最初の足止め地点、到達Lv・AP、装備更新、残金、魔石制作数、出題数を照合する。単戦との差が大きければ道中の消耗、技能習得、装備入手の順に切り分ける。S②・S③の数値は改定前の参考値とする。
5. 実機でのテンポ・可読性と操作負担は別に確認する。再現した問題と調整候補を分け、機械計測だけでゲーム数値を変更しない。

### 敵再設計の公開範囲を固定する (基準 #1037)

- 単戦は新規遠征の出発時スナップショットを使用し、`enemyBossRevision`、
  `enemyBossReleaseIds`、`enemyIndividualReleaseIds` と戦闘生成後に
  実際に適用された配置IDを生データに残す。公開範囲外の候補データは旧挙動のまま測定する。
  旧版の単戦JSONLへの追記・異なる公開集合の混合は禁止。
- 62df7be時点の公開集合はボス61配置ID・個別44識別ID。全設計配置が公開済みという意味ではない。
  試行による実観測IDは集計の `observedBossPlacements` / `observedIndividualPlacements` に記録する。
- 対象選択は戦闘画面・実行時の判定を利用する。石化敵を除外、対応治療先を維持し、
  追加選択型の技能は利用可能な選択肢から確定する。素材・資源・品物の選択を要する一部技能は依然として
  自動方策の対象外であり、装着・発動しないことを技能自体の弱さと区別する。
- 再開前に `node --test game/tests/integration-matrix.test.js`。
  全体の小規模動作確認は、コミット固定後に
  `node game/verification/integration/run.mjs smoke NEW_DIR`。
  その後、battle / roles / jobs / pressure / campaign を独立した出力先で実行する。
  全公開範囲確定前の測定は暫定値とし、旧データ・異なるコミットと混同しない。

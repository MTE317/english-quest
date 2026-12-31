# 2026-12-31 夜間統合検証基盤

本体データやゲーム性能を変更しない検証専用の入口。基準mainは
`a8309361e37299a4c74291ee0f1c88b30c677f30`（#1081–1087反映後）。
#1088は当時別作業の魔石UIであり、この基盤とは分離する。
Node.js 22以降、Git作業ツリーが必要。リポジトリrootから起動、ブラウザや実ユーザーデータ不要。

## 既存資産と再利用方針

| 資産 | 利用/制約 |
|---|---|
| `phase-bf/native-comparison.mjs` | 公開版マスター、最新遠征の敵動作世代、合法重量・装着スキル、実戦闘APIの単戦。歴史的な既定seed/品質を維持し、任意seed/品質/魔石/購入品設定を追加 |
| `phase-bf/party-comparison.mjs` / `gear-comparison.mjs` | 6人編成の合法fixture、専用魔石・装備差を検査。合成ジョブ解放と自然解放を区別 |
| `magic-b7/campaign.mjs` | 新規ゲーム、正規の探索・戦闘・報酬精算・AP習得・購入・装備推薦・魔石制作/装着、学習問題処理。既存の初級/標準/熟練/収集方策とチェックポイントを利用 |
| `magic-b7/public-campaign-policy.mjs` | 現行の解放条件・在庫を使う。戦利品探索の見積りを追加、素材不足なら利用しない |
| `step2-simulation/replay-combat.mjs` | 実battleの入力、行動候補、正誤解決、消耗テレメトリ。簡易勝敗モデルではない |
| `magic-b7/settle.mjs`, `economy.mjs` | 歴史的精算/制作の条件付き比較。別途5/10/20周の実状態継続型を整備。自然勝率ではない |
| `final-playtest-gate-20261231`, `player-description-audit`, `enemy-description-audit` | 以前の検証証跡（#1080以前）。新仕様の実測と混同しない |
| `sim/*.py`, 初期の旧装備/調合/探索ハーネス | 歴史資料のみ。現行の品質・魔石・実ドロップ構成の判定に流用しない |

## 単戦（合成合法fixture）

```sh
node game/verification/nightly-20261231/suite.mjs battle \
  --out /tmp/eq-battle-q0 --stars 1,2,3,4,5,6,7,8,9,10,11,12 \
  --runs 2 --seed 391720 --accuracy .8,.95 --scope all \
  --quality 0 --stones none --supplies '{"potion":5,"ether":7,"hi_revive_salts":3}'
# 同一戦闘ケースで上記 --out と --stones standard 又は --quality 1 を変更
node game/verification/nightly-20261231/summary.mjs /tmp/eq-battle-q0
# 2入力の場合は完全一致するケースseedと敵編成だけ比較する
node game/verification/nightly-20261231/summary.mjs /tmp/eq-battle-q0 /tmp/eq-battle-q1
```

`--mode matched`（既定）/ `roles`（魔石0/物理/魔法/防御/回復/状態異常）/
`gear`（標準/不足/高品質の既存比較）/ `jobs`（各職置換）/
`parties`（複数編成）/ `pressure`（前★装備の低育成）。
`--scope all`はmatchedのみ。他は役割ごと代表地点、`--runs`は編成抽選/戦闘seed数。
`--quality 0..3`・`--stones default|none|standard`、`--supplies`は現行店売り品IDと0〜10個のJSON。
`--mode parties --jobs warrior,knight,thief,white_mage,bard,black_mage` で6職の比較可能。
既存gear/pressure自体が品質を定義するため品質上書き不可。roles/gearは魔石上書き不可。
素材やゴールドで購入した設定の消耗品は合成fixture用であり、自然進行の実取得とは異なる。
標準供給の例はHP5/MP7/蘇生3（薬の段階は目的に応じてID変更）。
新規遠征から最新の敵世代を取得するが、単戦では毎回全回復、報酬は自然収支に加えない。
同★・中間Lvの比較、全初期職以外の合成解放は自然解放の証拠ではない。
勝率の推定値と95% Wilson区間、未決着、巡数、問題数、消耗、中央値/P90を別記する。
同じseedは同じ試行開始を保証、戦闘が分岐した後の乱数消費までは同一とは限らない。

## 自然進行（実取得）

```sh
node game/verification/nightly-20261231/suite.mjs campaign \
  --out /tmp/eq-earned --accuracy .8 --seed 391720 \
  --profile standard --effects none --bounty safe --trips 180
# 同じ出力・同一ソース・方策だけを使って上限を延長
node game/verification/nightly-20261231/suite.mjs campaign \
  --out /tmp/eq-earned --accuracy .8 --seed 391720 \
  --profile standard --effects none --bounty safe --trips 300 --resume yes
node game/verification/nightly-20261231/summary.mjs /tmp/eq-earned
```

`--profile beginner|standard|advanced|completionist`、`--effects none|standard|loot-search`、
`--bounty skip|safe|all`、`--route-cap 1..12`、`--max-battles` を指定可。
戦利品探索は実際に所持している素材のみ。学習正解率は入力確率（.65等）、
各遠征の実際の正答率も記録される。品質/魔石/職の無料配布は禁止。現行方策は初期6職維持、
転職や闘技場勝利を含む自然進行は別のearned arena検証が必要。
`--trips`を上限に止めるため、終盤に未到達なら未測定。
敗北はゲームの正規精算、watchdogは未決着扱い（報酬を捏造しない）。

## 共通の記録と再現条件

outputディレクトリには `manifest.json` (SHA、主要game/dataツリー、runner各SHA256、Node、設定、状態)、
`raw.jsonl`（逐次保存）、`diagnostics.log`。単戦は各条件の合成fixtureと装備/魔石台帳、
自然進行は原子的チェックポイントを保存。別のコミット・設定・中断で欠落した行を混入させない。
比較は `summary.mjs` を使う。途中経過の集計は試行数が完了予定数でないため探索・暫定として扱う。
失敗した run は diagnostics と raw を保存し、理由を修正して新ディレクトリで再測定。
単戦・実遠征固定fixture・強制踏破精算・自然進行を混同しない。
現行目標は標準攻略の同★、品質0–1、正答率80%を優先し、条件が違うセルで目標達成を断定しない。
高品質3/人工上位職・魔石は感度分析用。低試行数の上下振れは追加測定候補とする。

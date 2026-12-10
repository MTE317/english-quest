# 森王の門：敵の行動とEXPを分けた比較

基準 main: `d8a3262452ea0b91b6f358ef3e4fd0aaa61dd41b`（#490反映後）。ゲームのデータ・配布設定・セーブ・装備は変更しない。

## 中ボスのみ・同一条件

森王の門3戦目の実敵編成、正答率80%、6人、条件ごとに24シード。案はブルクの通常攻撃「根の拳」だけ単体化し、全体「薙ぎ払い斬撃」、強化、予告技、取り巻き、素の能力と報酬は変えない。配置に着いた瞬間の健康な編成を比較し、道中の消耗はこの実験には含めない。

| 想定編成 | 現行勝利 | 通常単体化の勝利 |
| --- | ---: | ---: |
| Lv9・★1標準 | 0/24 | 0/24 |
| Lv11・★1標準 | 0/24 | 0/24 |
| Lv9・★2レア武器+3中心 | 0/24 | 4/24 |
| Lv11・★2レア武器+3中心 | 1/24 | 9/24 |

[192戦の数値・装備ID](matched-fight.csv)。★1標準のLv9では単体化で出題が平均11.75→20.71問、勝利は増えない。武器が更新できた場合には改善するため、通常攻撃の変更単独を「詰まりを解消した」とは扱わない。

## 新規開始からの比較

同じ開始シードに現行／根の拳単体／★2の基礎EXP+50%／両方の4条件、正答率80%、日誌なし、公開ルールの無料町回復と補給あり。増やすのは★2の基礎EXPだけ。敵の数・能力・行動（EXP単独案）、AP・G・装備抽選は変えない。勝敗はゲームの処理で決まり、再戦の有無で乱数消費は分岐する。

```sh
node game/verification/forest-gate-pilot/matched-fight.mjs --write
node game/verification/difficulty-design/campaign-play.mjs --samples=3 --battles=90 --case=supplyOnly,bulkBasicSingle,xpStar2Plus50,bulkSingleXpStar2Plus50 --rules=combined > /tmp/forest-gate-current.json
node --experimental-vm-modules scripts/check-game-modules.cjs
```

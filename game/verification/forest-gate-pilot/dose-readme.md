# 森王の門：必要なEXP増加幅の比較

基準 main `e7b1852cf6c1ddf0eeeeea5b48fae8e869c9ecd1`（#492反映後）。新規6人・正答率80%・学習日誌なし・補給あり、現行の無料町回復と全滅時の戦利品消失。全4条件×同じ6つの開始シード、90戦上限。現行と「全★2＋50%」のシード1〜3は、ゲーム本体が不変の#492の結果を再利用。今回の新規試行は18系列・1,620戦。

| 条件 | ブルク「根の拳」 | 基礎EXPの変更 |
| --- | --- | --- |
| 現行 | 全体 | なし |
| 全★2＋25% | 単体 | 全★2の基礎EXP×1.25 |
| ★2後半＋50% | 単体 | 古い地下墓地・霧深い湿原・石守りの峠・青晶の洞窟だけ×1.50 |
| 全★2＋50% | 単体 | 全★2の基礎EXP×1.50 |

賞金首の固定報酬、AP、ゴールド、装備抽選、敵の能力・編成と世界の接続は変えない。「根の拳」以外の行動（全体の薙ぎ払い、予告技・強化）も現行のまま。獲得EXPは通常のレベル差減衰がかかる。条件の違いにより、その後の行動・乱数消費は分岐する。試行の単位は1回の新規開始系列であり、同一系列の再戦は別サンプルとして勝率に数えない。

## 結果と採用した変更

| 条件 | 森王の門突破 | 平均出題数（90戦まで） | 平均全滅 |
| --- | ---: | ---: | ---: |
| 現行 | 1/6 | 979.3 | 4.7 |
| ブルクの通常単体化＋全★2 EXP +25% | 3/6 | 1,021.2 | 3.5 |
| 同＋★2後半4地点だけ EXP +50% | 5/6 | 991.8 | 2.7 |
| 同＋全★2 EXP +50% | 5/6 | 974.0 | 2.5 |

[全24系列の比較](dose-results.csv)。選んだ後半4地点案では、今回の6系列での突破は61〜85戦。全域案と同じ5/6だったため、入口2地点の報酬を維持できる4地点案を採用。試行数は多くないため、後半案と全域案の同等性が証明されたわけではない。全試行の出題数は門突破後の戦闘も含むので、平均出題数から突破までの速さを直接比較しない。

新しい遠征だけがこの調整を持つ。旧遠征・旧戦闘、EXP以外の報酬、既存のレベル差・装備補正、賞金首の報酬、敵Lvは維持。★1・★3以降の報酬と敵の能力も変更しない。全MAPの調整、より低い正答率・別編成・学習日誌を使う場合は未検証。

## 再現

```sh
P=game/verification/difficulty-design/campaign-play.mjs
for mode in bulkSingleXpStar2Plus25 bulkSingleXpLateStar2Plus50; do
  node "$P" --samples=6 --seed-start=1 --battles=90 --case="$mode" --rules=combined --progress > "/tmp/$mode.json"
done
for mode in supplyOnly bulkSingleXpStar2Plus50; do
  node "$P" --samples=3 --seed-start=4 --battles=90 --case="$mode" --rules=combined --progress > "/tmp/$mode.json"
done
node game/verification/forest-gate-pilot/dose-summary.mjs /tmp/{bulkSingleXpStar2Plus25,bulkSingleXpLateStar2Plus50,supplyOnly,bulkSingleXpStar2Plus50}.json --write
```

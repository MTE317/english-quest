## 海王の宮殿と★5初到達の検証

水没街区を抜ける経路を壊さず、水没街区で回復・蘇生道具と闇よけの香を使う条件に重ねて比較。新規6人から、正答率80%、学習日誌なし、200戦上限。既存の装備・敵・収入で進める。

- `districtPrepWard`：水没街区のみ補給・闇よけ。宮殿では元のHP65%・MP40%基準で道具を使う。
- `palaceTownPrep`：宮殿3・6階の直前にもHP85%、MP65%を目安に実際の道具で補給する。
- `palaceWaterWard`：宮殿の補給に水よけの香を追加し、「海王の大津波」の水属性に備える。突・打撃のダメージすべてを減らす道具ではない。
- `palaceRoleAp`：補給と水よけに加え、MAP3地域のワープ石入手後に既存APを役割技能へ再投資。黒魔道士はネプトスの弱点「雷」に対応できる雷鳴などを追加。`palaceRoleApNoWater` は水香だけを外す比較。
- `palaceStocked`：補給と水よけに、店売りの上回復薬・魔力の霊水・癒しの香を追加。施設Lvと所持上限は変更しない。少数の参考比較とする。

各ケースは同じ出題率・開始シードを使い、行動分岐後は乱数列の消費が変わりうる。正答率60%や100%、別編成、日誌のプレイ時間、最適な人間操作はこの比較に含めない。

```sh
mkdir -p /tmp/eq-palace-evidence
for mode in districtPrepWard palaceTownPrep palaceRoleAp palaceRoleApNoWater; do
  node game/verification/difficulty-design/campaign-play.mjs \
    --case="$mode" --rules=combined --live-forest-gate --trace-entry --progress \
    --seed-start=1 --samples=6 --battles=200 \
    > "/tmp/eq-palace-evidence/$mode.json"
done
node game/verification/star3-natural-entry/palace-summary.mjs /tmp/eq-palace-evidence/*.json
```

宮殿勝利時のLv・戦闘番号・出題数は勝った系列のみの中央値で、勝ちやすさの分母は全系列。店の支出には調合費を含めず別列。★5の初戦とMAP4の地域初戦は別。

次地域の戦闘・実獲得EXP/APも記録する場合は `--trace-entry --trace-sites=map4_thundercrest,map4_firmament_altar` を併用できる。存在しない地点IDはエラーとする。

## 200戦時点の結果
| 条件 | 水没街区突破 | 海王の宮殿突破 | ★5初戦 | ★5基準ボス討伐 | ★6初戦 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 水没街区の対策のみ | 5/6 | 1/6 | 1/6 | 0/6 | 0/6 |
| 宮殿でも補給 | 5/6 | 2/6 | 2/6 | 0/6 | 0/6 |
| 宮殿補給＋役割AP（宮殿で水よけなし） | 6/6 | 4/6 | 4/6 | 0/6 | 0/6 |
| 宮殿補給＋役割AP＋水よけ | 6/6 | 5/6 | 5/6 | 1/6 | 1/6 |

- [集計CSV](palace.csv)。補給・役割AP・水よけを組み合わせた条件で、海王の討伐は中央値140戦目、そこまでに約1,536問。★5初戦は中央値153戦目・Lv13。水よけを入れない同じ方針の討伐は中央値171戦目・約1,706問。中央値は勝った系列のみで、到達率と併せて読む。
- 先行2系列では上位回復品も用意した条件は宮殿突破1/2。道具の購入だけで中央値29,620G（同じ2系列の役割AP条件は19,105G）。購入を増やせば安定するとは判断しない。
- 勝ち方を理解するための試験であり、敵やプレイヤーのゲーム本体の値、入手条件、セーブを変えていない。MAP3で勝てた編成を次の★5〜6に持ち越し、初回装備・技能と獲得資源、敗北地点を確認する。

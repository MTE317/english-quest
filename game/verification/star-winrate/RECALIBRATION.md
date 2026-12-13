# ★別の敵難易度再調整
基準 main: `71737853f1de0d27b04774227902b49e006eebe1`。比較用 [#609](https://github.com/MTE317/english-quest/pull/609) は現行の敵戦術世代や地点専用の通常攻撃対象設定を戦闘前に適用していなかった。今回、実ゲームと同じ関数を呼ぶ。道具棚・強化上限は #610/#611 の現行実装で読む。★1 S0は初期配布、全段階で初期6職・80%・継承なし・学習日誌なし。予備測定と新しい基準値は区別する。

## ★1：測定中
- 候補探索はHP・STR・MAGのみ。異なる★への同じ敵IDの出現には反映しない。地点ごとの役割別目標差から候補を選び、複数地点に出る同じIDは出現重みで集約する。S2以上の通常戦で出題が増える候補には罰則。数値を大きく動かすだけで意味のある改善がない場合は現行維持。
- 変更候補・全条件の試行数・勝敗・95% Wilson区間・平均巡数・出題数・終了時HP/MP・戦闘不能・道具消費・ボス到達をJSONで出力する。珍しい役割の未出現は欠測。固定戦の200試行は200種類の編成を意味しない。
- 連戦は既存の地点/階/編成をゲーム戦闘エンジンで進み、HP/MP/道具を持ち越す。任意賞金首を挟む自然な遠征の頻度、装備獲得による途中交換、プレイヤーの多様な方針は直接試していない。
- この時点では敵マスター・本番・mainは未変更。最終候補を評価後に変更表を追加する。★8は対象外。

```sh
mkdir -p /tmp/star1
node game/verification/star-winrate/calibrate.mjs 1 search /tmp/star1 0 8
node game/verification/star-winrate/calibrate.mjs 1 verify /tmp/star1 0 200 12
node game/verification/star-winrate/calibrate.mjs 1 verify /tmp/star1 2718 200 12
```

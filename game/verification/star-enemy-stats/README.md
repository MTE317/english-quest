# ダンジョン★別・敵Lv/能力の検証

[#596](https://github.com/MTE317/english-quest/pull/596) の★2試作を踏まえ、出現先のダンジョン★と敵IDで値を選ぶ。敵ID・名前・図鑑・技・条件・予告・付与率・属性相性・編成・道・ドロップ設定は変えない。戦闘Lvが既存のLv差EXPに影響する場合は別に記録する。

## 試遊

本番は★3〜7の採用版を新規遠征に適用する。下記のローカル試遊では指定した★だけを有効にできる。別プロファイルで試遊する。

```sh
python3 game/verification/star-enemy-stats/serve.py --stars 3
```

Windowsは `py -3` でも可。[http://127.0.0.1:8897/game/](http://127.0.0.1:8897/game/) で新規開始する。出発時に各★の設定版を記録する。開始済み遠征には切り替えを適用しない。試遊中のセーブは同じ設定版を持つ試遊環境で再開する。版を更新する際は旧版も残す。すでに確定した戦闘の敵情報は通常どおりセーブに残る。

## 初稿と採用判断

各★で旧Lvの役割内の位置を指定帯に写す。通常・季節、強敵・エリート・賞金首、中ボス、ボスの帯は別。高い戦闘LvをHP/攻撃に直接掛けない。HP・STR/MAGの小幅な初稿を既存の敵データに加え、同じ装備・編成の比較で悪化する地点は調整または保留する。初稿を本番用の確定値とみなさない。

全出現枠は四季、抽選編成、固定の取り巻き、賞金首・護衛を含む。悪化がないこと、前★の装備でその地点を初めて攻略できること、更新後に改善することは独立に確認する。到達時の残MPは記録のみ。実取得装備を別地点にコピーした試験と自然進行は別集計。

## 再計測（ゲーム本体の戦闘・報酬処理を使用）

```sh
node game/verification/difficulty-design/campaign-play.mjs --public-audit --public-branches --case=public80 --legacy-enemy-stats --battles=75 --samples=2 --star-entry-snapshots=3,4,5 > /tmp/star-early.json
node game/verification/star-enemy-stats/replay.mjs /tmp/star-early.json 3 > /tmp/star3-entry.json
node game/verification/star-enemy-stats/replay.mjs /tmp/star-early.json 3 --updated > /tmp/star3-updated.json
node game/verification/star-enemy-stats/summarize.mjs /tmp/star3-entry.json
node game/verification/star-enemy-stats/changes.mjs 3
```

シード1・2の新規6人、80%（独立した正誤乱数）、学習日誌なし。既存の道具屋で買った在庫を引き継ぎ、戦闘間に実際の蘇生薬・HP薬・MP薬を消費する。各地点は両方に同じスナップショットを渡し、同じ編成・回答条件で比較。別地点に実取得状態を写した場合は、その地点の自然な解放や到達を証明しない。道中とボスを分けるため、現行が実際に到達したボスは、その時点の同じHP/MP・手持ちから初戦のみの再戦も行う。到達しなかったボスは比較なし。後半の対照は150戦・単一シードの別ファイルを使える。出題・敵行動の乱数を同じ条件にしても、一方の行動結果が変わればその後の消費順は変わり得る。

後半の★は `--battles=150 --samples=2 --star-entry-snapshots=3,4,5,6,7` でキャプチャ。戦闘比較の実受取EXP/APは本体の勝利精算値（確認用の出題なので、単語別のSRS経験値ボーナスは含まない）。自然進行の到達ステートは公開教材で作成したもの。

## 本番適用

公開設定は `data/balance.json` の `encounter_stat_preview`。★3/4/5/6/7の採用版は3/1/2/2/2。旧版は無効のまま再開用に保持する。★2の試作は対象外。比較結果は公開前の測定であり、★6の未突破地点、★7装備での攻略とアズラヴェルには引き続き未検証が残る。

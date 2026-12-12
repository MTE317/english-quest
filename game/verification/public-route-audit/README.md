# 公開版相当の新規6人進行を再検証する

起点: [main eb22d74c、敵行動 #572](https://github.com/MTE317/english-quest/commit/eb22d74cf39d2125d08c5b7686c628142722b91f)。本番装備・敵・戦闘フラグを変更しない。通常の新規6人、学習日誌なし、付与装備なし。実際の習得・ドロップ・町装備・買い物・強化・帰還・再挑戦を呼ぶ。戦闘コマンドは共通の自動選択なので人間の最適操作とは異なる。

```sh
node game/verification/difficulty-design/campaign-play.mjs \
  --public-audit --trace-entry --trace-progression --battles=125 --samples=2 \
  --case=public80,public65,public95 --progress > /tmp/eq-public-route.json
node game/verification/difficulty-design/campaign-play.mjs \
  --public-audit --public-branches --trace-entry --battles=140 --samples=2 \
  --case=public80 --progress > /tmp/eq-public-branches.json
```

- 解放済みワールドストーン・踏破条件・実際の出口を使う。ボスを追う経路と、獣群の谷・群生の野原・井戸側の分岐をたどる経路を分ける。
- 学習日誌は使用しないが、教材00の実出題と学習履歴・経験値補正は反映。モデルの2遠征を1学習日とする。英語の正誤乱数と戦闘の乱数を分ける。
- 初回装備更新、訪問と最初の出題累計、ボス前6人のHP/MPと個別AP、ボスの勝敗・出題を記録。実際の出題中セーブと、観測された敵の予告を種類ごとに保存して、出題・対象・手番・敵状態が同じまま再開する。
- ブラウザ試験は戦闘器具や事前装備の注入なし。隔離プロファイルで草原3戦を操作し、最初の出題再読込と戦利品を持ち帰った後の再読込を検証。

```sh
python3 -m http.server 8855 --bind 127.0.0.1
# 別シェル。Nodeから playwright-core を参照できる環境で実行。
BASE_URL=http://127.0.0.1:8855 CHROMIUM_PATH=/path/to/chromium \
  node game/verification/public-route-audit/browser.cjs
```

## 実測（基準 main eb22d74c）

非公開の装備差分は含めない。6人は出発前に現行の習得リストから攻撃・回復などを選び、実際のAPを消費する。賞金首は現行UIに合わせて遭遇時に挑戦する。1シードにつき初期状態から独立に実行し、途中の装備や資源を注入していない。同じ結果は上記コマンド後、`node game/verification/public-route-audit/summarize.mjs /tmp/eq-public-route.json /tmp/eq-public-branches.json` で確認できる。

| 経路・正答率 | 上限／試行 | 到達・クリア | 主な再挑戦地点 |
| --- | --- | --- | --- |
| 基準ボス・65% | 125戦×2 | 森林の王門2/2、MAP3入口2/2、MAP4到達0/2 | MAP3 水没区画 |
| 基準ボス・80% | 125戦×2 | 森林の王門2/2、海王宮1/2、MAP4到達1/2 | 森林の王門・海王宮 |
| 基準ボス・95% | 125戦×2 | 森林の王門2/2、海王宮1/2、MAP4到達1/2 | 森林の王門・海王宮 |
| 分岐・80% | 140戦×2 | MAP1〜5入場2/2、MAP5腐食研究所2/2、最終区画踏破0/2 | 封門の回廊・最終区画 |

- 分岐経路のMAP2／3／4／5への初到達は両試行で16／45／59／66戦目。獣群の谷・群生の野原・街道の井戸側から別のストーンを実ゲーム処理で開いた。森林の王門のクリアはMAP3以降への必須条件ではない。
- 上記8試行すべてで草原3勝後に初めて装備を更新、8〜9点。80%の基準経路の例（シード1）の初回グラム到着は6人合計HP1,094・MP167、31問・6巡で勝利。分岐2試行は140戦で1,729／1,746問、全滅各4回と撤退各1回。失敗地点・到達HP／MP・出題数・APは [結果JSON](results.json)。
- 390px Chromium隔離ブラウザーで初期装備のまま草原3勝（72問、58正解）、9点と11,490Gの状態で帰還。回答前・帰還後の再読込確認、ブラウザーエラーなし。これは上記エンジン試算とは別の試験。
- 出題と発生した予告の途中再開で、同じ敵・対象・手番を確認。別に、町の保存書き込みに失敗したときの全滅／巡数超過を再現し、修正は [#581](https://github.com/MTE317/english-quest/pull/581) に分離した。

最終区画での敗北は進行不能バグとは扱わない。本試験は方針・シードの少数比較で、全45地点の踏破、端末上の全編操作、★7装備の自然入手時期や本番反映の判断は含まない。

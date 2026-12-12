# 川沿いの草原 → 街道の井戸：装備更新のローカル試遊

基準 main: `331e857b`。[#506](https://github.com/MTE317/english-quest/pull/506) の装備適性なし・ジョブ別重量上限と、[#507](https://github.com/MTE317/english-quest/pull/507) の [★1銘柄表](../../../docs/design/equipment-redesign-20261212/star1-equipment.csv) を接続した。通常ルートで抽選される対象85銘柄（武器・頭・胴・腕・盾）を網羅。井守の戦鎚と川沿いの草原のラピッドガードも既存の入手経路から入る。台帳にあるフェアリーエイジスはこの2地点の対象外なので、新定義を取得しない。

- 公開フラグはOFF。試遊では新規開始時だけ重量制を有効にする。既存セーブを変換せず、試遊で取得した個体には専用世代を保存する。★0初期装備、既存個体、マント・装飾品、他地域、敵データや報酬の確率・個数、素材、学習、ジョブは変えない。
- 銘柄のコモン+0の値は最終基礎値として採用。旧制作・武器種・両手の係数を二重に掛けない。差分成長は現行のレアリティ・強化曲線を使う。固定回復杖MNDは現行の強化連動を保持。固定効果・固定属性は抽選候補から除外する。
- 両手・片手の既存の組合せを保持。武器・盾の個別SPDは #507、胴・頭・腕の分類由来SPDと回避は既存経路。武器種の能力参照と技能そのものは変更しない。
- 現行仕様では遠征中に装備変更できない。草原から井戸へそのまま進む試行では取得品を着けない。装備更新を比較する試行は草原3勝→井戸に移動・初期の帰還の羽で帰還→町で「おまかせ装備」→井戸に再入場。

## 試し方

プレビュー用Gitブランチを取得し、普段のセーブとは別のポート／ブラウザプロファイルを使う。下記サーバーはチェックインしたデータを書き換えず、試遊スイッチの応答だけを差し替える。

```sh
python3 game/verification/intro-equipment-trial/serve.py
# http://127.0.0.1:8892/game/party.html
```

## 検証手順

```sh
node scripts/build-intro-equipment-trial.mjs | diff - data/intro_equipment_trial.json
node --experimental-vm-modules scripts/check-game-modules.cjs
node --test game/tests/intro-equipment-trial.test.js
node game/verification/intro-equipment-trial/replay.mjs 32 --raw > /tmp/early-equipment-results.json
# playwright-core と Chromium が必要（試遊サーバーを起動して別シェルで実行）
node game/verification/intro-equipment-trial/browser-smoke.mjs
```

ブラウザ390pxの確認は、草原の実際のドロップ処理から得た「銅の大盾」1点を所持品に置くテストだけを注入し、比較画面・重量・装備・再読込時の同一UIDを画面から確認。全戦闘をブラウザで手動操作した試験とは区別する。

再生は同じ既定6人＋各職の習得可能な先頭アクティブ、正答率65/80/95%、4季節、実エンジンの戦闘・勝敗・戦利品・帰還・装備処理。戦闘ごとの遭遇乱数と回答乱数を固定して、ドロップで乱数の消費数が変わっても敵を比較できるようにした。装備更新後の行動選択は同じ方針で、装備差に応じて変わる。学習日誌、賞金首戦、購入、意図的な周回・強化は行わない。

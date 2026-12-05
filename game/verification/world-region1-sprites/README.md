# 初期地域：敵のドット絵

| スライム | スクル | ポルニル | ネヴェル |
| --- | --- | --- | --- |
| ![スライム](../../assets/enemies/slime.png) | ![スクル](../../assets/enemies/nut_squirrel.png) | ![ポルニル](../../assets/enemies/pollen_bug.png) | ![ネヴェル](../../assets/enemies/snow_hare.png) |

| ラットル | ヴェスパー | アラネア |
| --- | --- | --- |
| ![ラットル](../../assets/enemies/cave_rat.png) | ![ヴェスパー](../../assets/enemies/cave_bat.png) | ![アラネア](../../assets/enemies/m01_001.png) |

川沿いの草原と街道の井戸の通常敵7種。スライムは両方に出る。48×48の透過PNGを現行の敵アイコン枠の中で使う。回答中は最大30px。絵のない敵、他のダンジョン、画像を読めない場合は今までの絵文字を保つ。タップ・クリックは従来の敵ボタンが受け、攻撃対象の選択・図鑑表示の動作を変えない。

検証：48px・30pxで輪郭を確認。ファイル、寸法、通常敵プールの網羅、対象外と読み込み失敗時のフォールバックを自動テストで確認。先行分は公開版で新規開始から草原へ入り、スクル画像の表示（48px・出題中30px）、図鑑、対象選択から出題まで確認済み。追加4種は同じ描画経路を使う。

## スマホ幅の再現手順
Chromiumのスマホ相当幅320px・390pxで、草原と井戸への入場・図鑑のタップ・通常攻撃の出題・同じ問題からの再開を確認した。4条件とも横スクロールおよびページエラーなし。[結果](browser-results.jsonl)。実機Safariは未確認。

リポジトリのルートで配信サーバーを立て、別のターミナルから実行する。以下はLinuxの例。手元にChromiumがある場合は `CHROMIUM_PATH` で指定できる（その場合、`@sparticuz/chromium` は不要）。テストは実ユーザーのデータを読まず、分離した新規ブラウザープロファイルを使う。井戸は到達済みのテストデータから町のワープを操作する。

```sh
python3 -m http.server 8769 --bind 127.0.0.1
# 別のターミナル（同じリポジトリのルート）
deps="$(mktemp -d)"
npm install --prefix "$deps" playwright-core@1.65.2 @sparticuz/chromium@158.0.0
NODE_PATH="$deps/node_modules" node game/verification/world-region1-sprites/browser-smoke.cjs
```

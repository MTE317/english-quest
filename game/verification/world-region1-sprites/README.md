# 初期地域：敵のドット絵

[制作基準：承認済みの元のB](../../assets/enemies/STYLE.md)。川沿いの草原・街道の井戸・木漏れ日の小道・森境の旧道・古い地下墓地の通常敵22種をBで揃えた。

| スライム | スクル | ポルニル | ネヴェル |
| --- | --- | --- | --- |
| ![スライム](../../assets/enemies/slime.png) | ![スクル](../../assets/enemies/nut_squirrel.png) | ![ポルニル](../../assets/enemies/pollen_bug.png) | ![ネヴェル](../../assets/enemies/snow_hare.png) |

| ラットル | ヴェスパー | アラネア |
| --- | --- | --- |
| ![ラットル](../../assets/enemies/cave_rat.png) | ![ヴェスパー](../../assets/enemies/cave_bat.png) | ![アラネア](../../assets/enemies/m01_001.png) |

| モルキノ | ピクシー | マイコニド | リュミエル |
| --- | --- | --- | --- |
| ![モルキノ](../../assets/enemies/poison_cap.png) | ![ピクシー](../../assets/enemies/prank_pixie.png) | ![マイコニド](../../assets/enemies/mushroom_soldier.png) | ![リュミエル](../../assets/enemies/glowmoss_sprite.png) |

| ワーグ | ゴブリン | アルブレイド |
| --- | --- | --- |
| ![ワーグ](../../assets/enemies/wolf_pup.png) | ![ゴブリン](../../assets/enemies/goblin.png) | ![アルブレイド](../../assets/enemies/m01_002.png) |

| スケルトン | ブリガンド | ヴェノクス | レヴナント |
| --- | --- | --- | --- |
| ![スケルトン](../../assets/enemies/skeleton.png) | ![ブリガンド](../../assets/enemies/fort_bandit.png) | ![ヴェノクス](../../assets/enemies/poison_spider.png) | ![レヴナント](../../assets/enemies/wandering_armor.png) |

| サラマンダー | ノクレイヴ | フリジア | モルグ |
| --- | --- | --- | --- |
| ![サラマンダー](../../assets/enemies/fire_lizard.png) | ![ノクレイヴ](../../assets/enemies/dark_crow.png) | ![フリジア](../../assets/enemies/ice_ghost.png) | ![モルグ](../../assets/enemies/bog_zombie.png) |

川沿いの草原・街道の井戸・木漏れ日の小道・森境の旧道・古い地下墓地の通常敵22種。スライム・スクル・ラットルの絵は同じ敵が出る地点で共用する。48×48の透過PNGを現行の敵アイコン枠の中で使う。回答中は最大30px。絵のない敵、他のダンジョン、画像を読めない場合は今までの絵文字を保つ。タップ・クリックは従来の敵ボタンが受け、攻撃対象の選択・図鑑表示の動作を変えない。

検証：48px・30pxで輪郭を確認。ファイル、寸法、通常敵プールの網羅、対象外と読み込み失敗時のフォールバックを自動テストで確認。先行分は公開版で新規開始から草原へ入り、スクル画像の表示（48px・出題中30px）、図鑑、対象選択から出題まで確認済み。

## スマホ幅の再現手順

Chromiumのスマホ相当幅320px・390pxで、草原・井戸・小道・旧道・墓地への入場・図鑑のタップ・通常攻撃の出題・同じ問題からの再開を確認した。23条件すべてで横スクロールおよびページエラーなし。元のBに揃えた5地点の通常敵22種はそれぞれ画像の読み込みまで確認した。小道の4種は春・夏・秋の遭遇で確認。[結果](browser-results.jsonl)。実機Safariは未確認。

リポジトリのルートで配信サーバーを立て、別のターミナルから実行する。以下はLinuxの例。手元にChromiumがある場合は `CHROMIUM_PATH` で指定できる（その場合、`@sparticuz/chromium` は不要）。テストは実ユーザーのデータを読まず、分離した新規ブラウザープロファイルを使う。井戸・小道・旧道・墓地は到達済みのテストデータから町のワープを操作する。全ケースでシードと季節を固定する。墓地後半は4階直前の試験用セーブから実UIを操作し、四季ごとの敵を確認。最初の3戦の通しプレイとは区別する。

```sh
python3 -m http.server 8769 --bind 127.0.0.1
# 別のターミナル（同じリポジトリのルート）
deps="$(mktemp -d)"
npm install --prefix "$deps" playwright-core@1.65.2 @sparticuz/chromium@158.0.0
NODE_PATH="$deps/node_modules" node game/verification/world-region1-sprites/browser-smoke.cjs
```

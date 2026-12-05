# 初期地域：敵のドット絵

[制作基準：承認済みの元のB](../../assets/enemies/STYLE.md)。初期地域7地点の通常敵とボス、計30種をBで揃えた。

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

| リュネット | グルヌ | ボグル | ウィスピル |
| --- | --- | --- | --- |
| ![リュネット](../../assets/enemies/m01_006.png) | ![グルヌ](../../assets/enemies/marsh_frog.png) | ![ボグル](../../assets/enemies/mud_slime.png) | ![ウィスピル](../../assets/enemies/wisp_dragonfly.png) |

| ガーディアン | パピリオン | トロール | グランドル（ボス） |
| --- | --- | --- | --- |
| ![ガーディアン](../../assets/enemies/stone_statue.png) | ![パピリオン](../../assets/enemies/paper_golem.png) | ![トロール](../../assets/enemies/rock_troll.png) | ![グランドル](../../assets/enemies/stone_giant.png) |

初期地域7地点の通常敵29種・ボス1種。スライムなど複数地点に登場する敵は同じ絵を使う。48×48の透過PNGを現行の敵アイコン枠の中で使う。回答中は最大30px。絵のない敵、他のダンジョン、画像を読めない場合は今までの絵文字を保つ。タップ・クリックは従来の敵ボタンが受け、攻撃対象の選択・図鑑表示の動作を変えない。

検証：48px・30pxで輪郭を確認。ファイル、寸法、通常敵プールの網羅、対象外と読み込み失敗時のフォールバックを自動テストで確認。先行分は公開版で新規開始から草原へ入り、スクル画像の表示（48px・出題中30px）、図鑑、対象選択から出題まで確認済み。

## スマホ幅の再現手順

Chromiumのスマホ相当幅320px・390pxで、7地点への入場・図鑑のタップ・通常攻撃の出題・同じ問題からの再開を確認した。33条件すべてで横スクロールおよびページエラーなし。元のBに揃えた7地点の通常敵・ボス30種はそれぞれ画像の読み込みまで確認した。小道の4種は春・夏・秋の遭遇で確認。[結果](browser-results.jsonl)。実機Safariは未確認。

リポジトリのルートで配信サーバーを立て、別のターミナルから実行する。以下はLinuxの例。手元にChromiumがある場合は `CHROMIUM_PATH` で指定できる（その場合、`@sparticuz/chromium` は不要）。テストは実ユーザーのデータを読まず、分離した新規ブラウザープロファイルを使う。草原以外は到達済みのテストデータから町のワープを操作する。全ケースでシードと季節を固定する。墓地は後半入口、峠は後半入口とボス前の試験用セーブから実UIで戦闘に入る。四季限定の敵やボス画像を再現するためで、途中の戦闘を通しで攻略したこととは区別する。

```sh
python3 -m http.server 8769 --bind 127.0.0.1
# 別のターミナル（同じリポジトリのルート）
deps="$(mktemp -d)"
npm install --prefix "$deps" playwright-core@1.65.2 @sparticuz/chromium@158.0.0
NODE_PATH="$deps/node_modules" node game/verification/world-region1-sprites/browser-smoke.cjs
```

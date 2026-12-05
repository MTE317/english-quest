# MAP1の敵ドット絵と配置

[制作基準（元のB）](../../assets/enemies/STYLE.md)と[#249の設計](../../../docs/specs/world-map-expansion.md)に沿った実装。既存15種に加え、井戸1種・獣群の谷12種・古城4種の17種を追加した。出現率、戦闘数、敵の能力、報酬、セーブは変更しない。

## 配置

| 地点 | 戦闘・候補 | 新規画像 |
| --- | ---: | ---: |
| 01 川沿いの草原 | 3戦・4種 | 0種 |
| 02 街道の井戸 | 3戦・4種 | 1種 |
| 03 木漏れ日の小道 | 3戦・7種 | 0種 |
| 04 森境の旧道 | 3戦・4種 | 0種 |
| 06 花咲く丘 | 3戦・6種 | 0種 |
| 08 古い街道 | 3戦・4種 | 0種 |
| 13 群生の野原 | 4戦・3種 | 0種 |
| 14 獣群の谷 | 8戦・12種 | 12種 |
| 15 荊冠の古城 | 9戦・4種 | 4種 |

## 透過PNGのプレビュー（通常48px・中ボス64px・ボス72px）

| グラフィック | 敵 | 出現地点 | 画像 |
| --- | --- | --- | --- |
| ![スライム](../../assets/enemies/slime.png) | スライム | 01・02・03 | 既存B |
| ![スクル](../../assets/enemies/nut_squirrel.png) | スクル | 01・03・06・13 | 既存B |
| ![ポルニル](../../assets/enemies/pollen_bug.png) | ポルニル | 01 | 既存B |
| ![ネヴェル](../../assets/enemies/snow_hare.png) | ネヴェル | 01 | 既存B |
| ![ラットル](../../assets/enemies/cave_rat.png) | ラットル | 02・04・08・13 | 既存B |
| ![ヴェスパー](../../assets/enemies/cave_bat.png) | ヴェスパー | 02 | 既存B |
| ![井守のグラム](../../assets/enemies/map1_well_keeper.png) | 井守のグラム | 02 | 新規 |
| ![モルキノ](../../assets/enemies/poison_cap.png) | モルキノ | 03・06 | 既存B |
| ![ピクシー](../../assets/enemies/prank_pixie.png) | ピクシー | 03・06 | 既存B |
| ![マイコニド](../../assets/enemies/mushroom_soldier.png) | マイコニド | 03・06 | 既存B |
| ![リュミエル](../../assets/enemies/glowmoss_sprite.png) | リュミエル | 03・06 | 既存B |
| ![アラネア](../../assets/enemies/m01_001.png) | アラネア | 03 | 既存B |
| ![ワーグ](../../assets/enemies/wolf_pup.png) | ワーグ | 04・08・13 | 既存B |
| ![ゴブリン](../../assets/enemies/goblin.png) | ゴブリン | 04・08 | 既存B |
| ![アルブレイド](../../assets/enemies/m01_002.png) | アルブレイド | 04・08 | 既存B |
| ![リュネット](../../assets/enemies/m01_006.png) | リュネット | 06 | 既存B |
| ![谷跳びのグルネ](../../assets/enemies/map1_valley_frog.png) | 谷跳びのグルネ | 14 | 新規 |
| ![谷翅のウィスパ](../../assets/enemies/map1_valley_wisp.png) | 谷翅のウィスパ | 14 | 新規 |
| ![土潜りのネブラ](../../assets/enemies/map1_valley_burrower.png) | 土潜りのネブラ | 14 | 新規 |
| ![針翅のノクシア](../../assets/enemies/map1_valley_needlewing.png) | 針翅のノクシア | 14 | 新規 |
| ![苔角のフェルン](../../assets/enemies/map1_valley_mossstag.png) | 苔角のフェルン | 14 | 新規 |
| ![裂糸のヴェノラ](../../assets/enemies/map1_valley_weaver.png) | 裂糸のヴェノラ | 14 | 新規 |
| ![角殻のカルド](../../assets/enemies/map1_valley_hornbeetle.png) | 角殻のカルド | 14 | 新規 |
| ![灰牙のヴォルク](../../assets/enemies/map1_valley_greymane.png) | 灰牙のヴォルク | 14 | 新規 |
| ![谷風のルクス](../../assets/enemies/map1_valley_hawk.png) | 谷風のルクス | 14 | 新規 |
| ![岩針のグラニス](../../assets/enemies/map1_valley_rockscorpion.png) | 岩針のグラニス | 14 | 新規 |
| ![崖駆けのラズカ](../../assets/enemies/map1_valley_ridgecat.png) | 崖駆けのラズカ | 14 | 新規 |
| ![鉄牙のボルガ](../../assets/enemies/map1_valley_ironboar.png) | 鉄牙のボルガ | 14 | 新規 |
| ![荊糸のヴェルナ](../../assets/enemies/map1_castle_weaver.png) | 荊糸のヴェルナ | 15 | 新規 |
| ![嘆きのレイス](../../assets/enemies/map1_castle_wraith.png) | 嘆きのレイス | 15 | 新規 |
| ![荊冠の黒騎士](../../assets/enemies/map1_castle_knight.png) | 荊冠の黒騎士 | 15 | 新規 |
| ![荊冠王（仮）](../../assets/enemies/map1_castle_lord.png) | 荊冠王（仮） | 15 | 新規 |

## 検証結果

- Node：対象の16テストすべて成功。全体は943件中940件成功、残る3件は既知の旧データ関連（旧戦闘保存、旧依頼精算、旧ルーン返還）。
- Chromium：スマホ幅320/390px、全32種・全9地点の35ケースで、48px表示、出題中30px以下、図鑑、攻撃、再読込後の問題保持を確認。谷の5体同時編成、井戸の中ボス、古城の最終ボスを含む。Safari実機は未確認。[ログ](browser-results.jsonl)
- [新規17種の個別指示](PROMPTS.md)

## 確認手順

対象は[#250の戦闘・配置検証](../world-map1/README.md)を引き継いだ全9地点。位置・区間・季節・ボスから候補を洗い出し、テスト用セーブで戦闘画面を開く。育成・戦闘結果の検証は#250を参照。

```sh
node --test game/tests/enemy-sprite.test.js game/tests/world-map1.test.js
# 別プロセスで python -m http.server 8769
NODE_PATH=/path/to/test/node_modules CHROMIUM_PATH=/path/to/chromium node game/verification/world-map1-art/browser-smoke.cjs
```

## #254対応：ボス画像の描き直し

| 敵 | 旧版 | #254対応版 | 4択中 |
| --- | :---: | :---: | ---: |
| 中ボス：井守のグラム | ![旧グラム](https://raw.githubusercontent.com/MTE317/english-quest/c5fd7ae0fae25f5ac7b6dd1922b845718e62e03c/game/assets/enemies/map1_well_keeper.png) | ![新グラム 64px](../../assets/enemies/map1_well_keeper.png) | 40px |
| 最終ボス：荊冠王 | ![旧荊冠王](https://raw.githubusercontent.com/MTE317/english-quest/c5fd7ae0fae25f5ac7b6dd1922b845718e62e03c/game/assets/enemies/map1_castle_lord.png) | ![新荊冠王 72px](../../assets/enemies/map1_castle_lord.png) | 45px |

グラムは肩・腕と石盾の塊を大きくし、荊冠王は冠の棘と白い顔を一目で読めるよう外套の細かい装飾を減らした。元のBの参照3体とそれぞれの旧絵を使い、ImageGenで1枚ずつ描き直した。表示サイズや戦闘データは#254から変更していない。狭い画面では従来どおり列幅に収まるよう自動縮小する。

[実ゲームのChromium検証ログ](boss-254-results.jsonl)：320/390px×2種×単独／5体で8ケース。5体は表示検証用セーブで、実際のボス編成は変更していない。両幅で中央の画像・図鑑・攻撃・再読込を確認。320pxの5体編成ではグラム59.5px、荊冠王64.9pxに収まる。Safari実機は未確認。

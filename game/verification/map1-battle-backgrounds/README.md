# ワールドマップ1の戦闘背景

採用済みの「川沿いの草原」のWebPを基準に、MAP1の残り8ダンジョンを描き分けた。地域の設定・敵の傾向は[敵編成仕様 #257](../../../docs/specs/map1-encounters.md)に沿う。ダンジョン名、敵、配置、戦闘処理、町や勝利画面は変更しない。

| 地点 | 構図 | 背景 |
| --- | --- | --- |
| 01 川沿いの草原 | 採用済み画像。変更なし | ![川沿いの草原](../../art/map1-grassland.webp) |
| 02 街道の井戸 | 組石の井戸底、湿った縁と静かな土の足場 | ![街道の井戸](../../art/map1-well.webp) |
| 03 木漏れ日の小道 | 樹冠越しの光と、空いた林床 | ![木漏れ日の小道](../../art/map1-woods.webp) |
| 04 森境の旧道 | 森から開けた土地への境、土の旧道 | ![森境の旧道](../../art/map1-old-road.webp) |
| 06 花咲く丘 | 春色の丘陵と四隅に寄せた草花 | ![花咲く丘](../../art/map1-hill.webp) |
| 08 古い街道 | 淡い石の道と奥の崩れた街道遺構 | ![古い街道](../../art/map1-highway.webp) |
| 13 群生の野原 | 背の高い草に縁取られた広い乾燥草地 | ![群生の野原](../../art/map1-field.webp) |
| 14 獣群の谷 | 段をなす崖と灰緑の河岸段丘 | ![獣群の谷](../../art/map1-valley.webp) |
| 15 荊冠の古城 | 茨の絡む窓と紫を帯びた古い石造広間 | ![荊冠の古城](../../art/map1-castle.webp) |

一覧プレビュー（左上の草原は既存素材）：

![MAP1の全9地点の戦闘背景](contact-sheet.webp)

## 制作方針

川沿いの草原を絵柄の参照とし、ImageGenで1地点ずつ制作。16:9のJRPGドット絵、中央～中央下は横に並ぶ敵5体用の低コントラストな地面とし、描き込みは奥・上部・左右隅へ寄せる。ゲーム素材は最近傍法で320×180pxに収め、ディザを使わずに色数を絞り、WebPのロスレス圧縮で書き出す。背景に人物・敵・文字・UIは含めない。

## 検証
320px実ゲーム表示（通常コマンド、敵5体の比較用編成）：

![320px幅での全9地点の戦闘画面](320px-five-enemies.webp)


```sh
node --test game/tests/scenery-map1-battle.test.js game/tests/scenery-grassland.test.js
# 別プロセスで python3 -m http.server 8769
NODE_PATH=/path/to/test/node_modules CHROMIUM_PATH=/path/to/chromium \
  node game/verification/map1-battle-backgrounds/browser-smoke.cjs
```

ブラウザー検証は実行時データを読み込んだ表示用セーブを使う。全候補の出現率・実際の数値バランスを測る試験ではない。実機Safariは未確認。

- [Chromiumログ](browser-results.jsonl)：全9地点 × 320/390px × 1/5体の36ケース。320×180の対応画像、1列配置・横はみ出しなし、敵PNGの読み込み、通常コマンド・4択を確認。320pxの敵5体表示と4択表示は目視でも確認。
- Node：背景の3件すべて成功。全体は948/952件成功で、ベース `f01f04e` の946/950件と同じ4件のみ失敗（旧セーブ3件・既存のモジュール版番号不一致1件）。既存の草原WebPは差分なし。

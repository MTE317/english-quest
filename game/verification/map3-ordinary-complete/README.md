# MAP3の通常敵画像を一括補完

既に専用画像のある白波の浜〜潮騒の洞窟（#350）、賞金首（#345）、固定ボス（#341）は保持する。残る通常敵22体だけを追加し、MAP3の9地点で図鑑の生息表示と戦闘の描画を揃える。

| ダンジョン | 新規画像 |
| --- | --- |
| 真珠の入り江 | クラーヴ、ニアド、ラメラ |
| 水没街区 | オッシア、ヴェリス、ネヴァル、水の大海蛇、クラル、セラグ |
| 月潮の祭壇 | アウレア、ゼフィール、セルーン、ニンビス、オルファ |
| 海王の宮殿 | グラシエン、シレクス、ピュラ、ブラス、ヴェスパ |
| 深淵の海溝 | メルク、モレイ、ネブラ |

- [元のB](../../assets/enemies/STYLE.md) に合わせ、通常48px・4択時30pxで判別できる48×48のRGBA PNG。Sprite URLには既存のモンスターIDを使い、別地域に同IDが登場する場合も再利用する。
- 配置、行動、報酬、バトル背景、保存は変更しない。画像取得できない場合は既存のフォールバックを使う。
- 320/390pxとも、敵画像のデコード、詳細ダイアログ、通常攻撃、4択での縮小・再読込後の問題保持を確認する。Chromiumのスマホ幅で、物理端末の検証ではない。

```sh
node --test game/tests/map3-ordinary-complete.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
CHROMIUM_PATH=/path/to/chrome node game/verification/map3-ordinary-complete/browser-smoke.cjs
```

`EQ_MAP3_ART_PLACES=27` のように地点を絞れる。終了コード0、標準出力の各JSON行が通過ケース。

[22体の画像一覧](contact-sheet.webp)。左上から表の順。

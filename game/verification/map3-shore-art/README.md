# MAP3序盤の通常敵ドット絵

[元のBの制作基準](../../assets/enemies/STYLE.md)を参照し、ImageGenで1体ずつ制作。最近傍・ディザなしで48×48pxの透過RGBA PNGに整え、暗い紺背景で48px／30pxの読みやすさを比較した。通常敵のID・ボス・賞金首・配置・報酬・セーブは変更しない。

| 敵 | 画像 | 見分ける目印 |
| --- | --- | --- |
| カイル | ![カイル](../../assets/enemies/map3_shore_kail.png) | 黄土色の巻貝・口の奥の小さな顔 |
| モム | ![モム](../../assets/enemies/map3_coral_momu.png) | 青緑の水の塊・丸い泡のまとまり |
| セルラ | ![セルラ](../../assets/enemies/map3_coral_cerula.png) | 赤いカニ・持ち上げた大きな片方のはさみ |
| リラ | ![リラ](../../assets/enemies/map3_glint_lira.png) | 青白い葉のような羽・黄緑の風の精 |
| ネーラ | ![ネーラ](../../assets/enemies/map3_tide_nera.png) | 青緑の魚・黄緑の背びれと斜めの濃い縞 |
| シル・リム | ![シル・リム](../../assets/enemies/map3_rime_syl.png) | 氷色のフード・暗い顔と金の目 |

白波の浜、珊瑚の浅瀬、潮風の断崖、潮騒の洞窟の通常敵画像がそろう。同じ通常敵IDが真珠の入り江・水没街区に再登場する場合も、専用PNGを使う。MAP3〜5の通常敵・賞金首で残る未制作画像は85体（MAP3賞金首4体とこの6体を入れた差分で再集計、地域間の同じIDは重複を除く）。

## 検証

```sh
node --test game/tests/map3-shore-sprite.test.js
CHROMIUM_PATH=/path/to/chromium node game/verification/map3-shore-art/browser-smoke.cjs
node game/verification/map3-bounty-art/audit-missing.mjs
```

Chromiumは現行の通常編成から敵を選んだテストセーブを使い、320px・390pxで戦闘、敵の詳細、通常攻撃と4択、再読込時の出題保持を確認。スマートフォン実機は未確認。

# MAP3〜5 ボスの専用ドット絵

この段階ではMAP3の6体を実装。既存の敵ID・出現条件・敵の強さ・戦闘・報酬・背景は変えない。絵がない敵や画像を取得できない場合の絵文字表示を維持する。

| 敵 | 専用画像 | 仕様 |
| --- | --- | --- |
| 珊瑚甲のシェルカ | ![珊瑚甲のシェルカ](../../assets/enemies/map3_coral_shelka.png) | 72px・珊瑚の角と横長の鋏 |
| 沈門のザルク | ![沈門のザルク](../../assets/enemies/map3_city_zalk.png) | 64px・石造りの門盾 |
| 沈都のネリス | ![沈都のネリス](../../assets/enemies/map3_city_neris.png) | 72px・紫の外套と冠 |
| 月潮のセレーネ | ![月潮のセレーネ](../../assets/enemies/map3_altar_selene.png) | 72px・月を形作るひれ |
| 潮門のトリトン | ![潮門のトリトン](../../assets/enemies/map3_palace_triton.png) | 64px・直立する青緑の門番 |
| 海王ネプトス | ![海王ネプトス](../../assets/enemies/map3_palace_neptos.png) | 72px・濃い群青の巻いた尾と冠 |

[元のBの制作基準](../../assets/enemies/STYLE.md)と見本3体を基に、ImageGenで敵単位に生成。背景を透過したまま、形を伸ばさず近傍点で縮小して、半透明の輪郭を残さないようPNGへ書き出した。規定サイズと英語4択中の縮小時を想定して暗い紺地に置き、輪郭・主色・印を見分けられることを確認した。

## 再現

- `node --test game/tests/map345-boss-art.test.js`：本体のボス表からID、透過PNG、寸法、画像取得失敗時の絵文字を検証。
- Chromium：別のシェルで `PORT=8769 node scripts/serve.cjs` を起動し、`CHROMIUM_PATH=/path/to/chromium EQ_BOSS_REGIONS=3 node game/verification/map345-boss-art/browser-smoke.cjs`。実際の固定戦闘をテスト用セーブで読み込み、幅320/390pxで画像、図鑑、通常攻撃、4択、再読込を確認する。端末実機は対象外。

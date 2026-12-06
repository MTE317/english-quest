# MAP3〜5 ボスの専用ドット絵

MAP3〜5の固定ボス・中ボス・任意ボス計19体を実装。既存の敵ID・出現条件・敵の強さ・戦闘・報酬・背景は変えない。絵がない敵や画像を取得できない場合の絵文字表示を維持する。

| 敵 | 専用画像 | 仕様 |
| --- | --- | --- |
| 珊瑚甲のシェルカ | ![珊瑚甲のシェルカ](../../assets/enemies/map3_coral_shelka.png) | 72px・珊瑚の角と横長の鋏 |
| 沈門のザルク | ![沈門のザルク](../../assets/enemies/map3_city_zalk.png) | 64px・石造りの門盾 |
| 沈都のネリス | ![沈都のネリス](../../assets/enemies/map3_city_neris.png) | 72px・紫の外套と冠 |
| 月潮のセレーネ | ![月潮のセレーネ](../../assets/enemies/map3_altar_selene.png) | 72px・月を形作るひれ |
| 潮門のトリトン | ![潮門のトリトン](../../assets/enemies/map3_palace_triton.png) | 64px・直立する青緑の門番 |
| 海王ネプトス | ![海王ネプトス](../../assets/enemies/map3_palace_neptos.png) | 72px・濃い群青の巻いた尾と冠 |
| 雷角のザイグ | ![雷角のザイグ](../../assets/enemies/map4_ridge_zaig.png) | 72px・群青の横向きの竜、稲妻形の金角 |
| 星泉のアステル | ![星泉のアステル](../../assets/enemies/map4_spring_aster.png) | 72px・銀と藍の細身の鹿、金の枝角 |
| 星門のオリオン | ![星門のオリオン](../../assets/enemies/map4_canopy_orion.png) | 64px・青紫の石造衛兵、胸に四方星 |
| 天蓋主カエロス | ![天蓋主カエロス](../../assets/enemies/map4_canopy_caeloth.png) | 72px・黄金の獅子、放射状のたてがみと竜尾 |
| 灰竜バルーク | ![灰竜バルーク](../../assets/enemies/map4_den_baruk.png) | 64px・灰色の低い竜、焦げた翼と短い爪 |
| 原竜リュザン | ![原竜リュザン](../../assets/enemies/map4_den_ryuzan.png) | 72px・深紅の古竜、広げた赤い翼と折れ角 |
| 炉心機バスティオン | ![炉心機バスティオン](../../assets/enemies/map5_foundry_bastion.png) | 72px・鋳鉄の炉心機、炉の胸と四角い槌腕 |
| 封門のグラムス | ![封門のグラムス](../../assets/enemies/map5_seal_gramus.png) | 64px・古びた紫の封門番、欠け角と骨面 |
| 昇降機アーコン | ![昇降機アーコン](../../assets/enemies/map5_tower_arkon.png) | 72px・青鋼の昇降機、縦長の頭部と押し槍 |
| 城核のヴェルティグ | ![城核のヴェルティグ](../../assets/enemies/map5_core_vertig.png) | 64px・紫灰の多脚機、外殻と一本の穿針 |
| 都心核ルメギス | ![都心核ルメギス](../../assets/enemies/map5_core_lumegis.png) | 72px・黒藍の湾曲装甲と紫の六角核 |
| 封骸オルテス | ![封骸オルテス](../../assets/enemies/map5_null_orthez.png) | 64px・象牙色の封骸と片側だけ大きな黒腕 |
| 零号アズラヴェル | ![零号アズラヴェル](../../assets/enemies/map5_null_azravel.png) | 72px・濃い臙脂の異形、二本の鉤腕と破れ角 |

[元のBの制作基準](../../assets/enemies/STYLE.md)と見本3体を基に、ImageGenで敵単位に生成。背景を透過したまま、形を伸ばさず近傍点で縮小して、半透明の輪郭を残さないようPNGへ書き出した。規定サイズと英語4択中の縮小時を想定して暗い紺地に置き、輪郭・主色・印を見分けられることを確認した。

## 再現

- `node --test game/tests/map345-boss-art.test.js`：本体のボス表19体からID、透過PNG、寸法、画像取得失敗時の絵文字を検証。
- Chromium：別のシェルで `PORT=8769 node scripts/serve.cjs` を起動し、`CHROMIUM_PATH=/path/to/chromium node game/verification/map345-boss-art/browser-smoke.cjs`。実際の固定戦闘をテスト用セーブで読み込み、幅320/390pxで画像、図鑑、通常攻撃、4択、再読込を確認する。端末実機は対象外。

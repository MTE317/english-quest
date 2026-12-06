# MAP3 賞金首4体のドット絵

[元のBの制作基準](../../assets/enemies/STYLE.md)のスライム・ラットル・ヴェスパーを参照し、ImageGenで1体ずつ制作。最近傍・ディザなしで48×48pxの透過RGBA PNGに変換。暗い紺地で通常の48pxと4択中の30pxに並べ、輪郭と特徴の違いを確認した。通常敵・ボス画像、賞金首の出現・能力・報酬・セーブ形式は変更していない。

| 敵 | 画像 | 見分ける目印 |
| --- | --- | --- |
| 潮牙のバルル | ![潮牙のバルル](../../assets/enemies/map3_bounty_barl.png) | 深青の鮫・大きな背びれと白い牙 |
| 潮翼のカエルム | ![潮翼のカエルム](../../assets/enemies/map3_bounty_caelum.png) | 藍色と青緑の翼・白い頭・鉤爪 |
| 沈鐘のデルギス | ![沈鐘のデルギス](../../assets/enemies/map3_bounty_delgis.png) | 緑青の沈鐘・黒い口の奥からのぞく金の目 |
| 深淵のモルラ | ![深淵のモルラ](../../assets/enemies/map3_bounty_morla.png) | 紫の尖った頭・外へ広がる太い触手 |

全7配置箇所は従来のモンスターIDを参照する。同じ賞金首は地点が変わっても同じPNG。戦闘・図鑑とギルドの生息情報は既存の画像解決を使い、取得失敗時は絵文字に戻る。

## 検証コマンド

```sh
node --test game/tests/map3-bounty-sprite.test.js
CHROMIUM_PATH=/path/to/chromium node game/verification/map3-bounty-art/browser-smoke.cjs
node game/verification/map3-bounty-art/audit-missing.mjs
```

Chromiumでは現行の遠征・賞金首データで作ったテストセーブを使い、320px・390pxで戦闘、図鑑、通常攻撃と4択表示、再読込後の問題保持を確認する。スマートフォン実機は対象外。

この差分でMAP3の賞金首4体の画像がそろう。基準のMAP3〜5で未制作だった通常敵・賞金首全95体のうち、未制作は残り91体（MAP間の再登場を重複計上しない）。ボス・背景は別。

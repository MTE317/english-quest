# MAP4の通常敵・賞金首の画像を一括補完

既に専用画像のある固定ボス（#347）と戦闘背景（#348）はそのまま。残る通常敵28体・賞金首4体だけを、MAP4の追加分として1つにまとめる。画像は [承認済みの元のB](../../assets/enemies/STYLE.md) に合わせた透明背景48×48 PNG。

- [登録対象の一覧](manifest.json) は図鑑・戦闘と同じ既存ID。複数地点に出る敵は同じ画像を使う。MAP5に再登場する3体も新しいアセットを重複追加せず、この画像を使う。
- 出現・行動・背景・報酬・保存は変更しない。画像がない場合や取得できない場合は、既存の絵文字表示に戻る。
- 全9地点の画像参照と、32体の48×48 RGBAを自動テスト。Chromiumではそれぞれの敵を実際の編成から選び、320/390pxで画像・詳細・攻撃・4択時の30px表示・再読込後の問題保持を確認。スマートフォン実機の検証とは区別する。

```sh
node --test game/tests/map4-ordinary-complete.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
CHROMIUM_PATH=/path/to/chrome node game/verification/map4-ordinary-complete/browser-smoke.cjs
```

地点を絞るには `EQ_MAP4_ART_PLACES=28,29,30`。各JSON行が通過ケース。

[32体の画像一覧](contact-sheet.webp)。左上から一覧の順。

# MAP5の通常敵・賞金首の画像を一括補完

MAP5の全9地点で、既存の固定ボス画像に加え、残る通常敵27体・賞金首4体を追加。MAP4から再登場する3体（クァーン、ヴォルク、シャーラ）は同じ敵IDの画像を共用する。既存の背景や絵は差し替えない。

- [承認済みの元のB](../../assets/enemies/STYLE.md) に合わせた48×48pxの透過PNG。 [登録対象](manifest.json) は図鑑・戦闘と同じID。
- 配置、個体数、ステータス、報酬、セーブ形式は変更なし。画像を取得できない場合の絵文字表示も維持。
- 全9地点の画像参照・画像形式を自動テスト。Chromium 320px・390pxで31体の表示、敵詳細、攻撃、4択時の縮小、再読込後の問題保持を検証。実機・Safariは未確認。

```sh
node --test game/tests/map5-ordinary-complete.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
CHROMIUM_PATH=/path/to/chrome node game/verification/map5-ordinary-complete/browser-smoke.cjs
```

地点で絞るには `EQ_MAP5_ART_PLACES=37,38`。各JSON行が通過したケース。

[画像一覧](contact-sheet.webp)。左上から登録対象の順。

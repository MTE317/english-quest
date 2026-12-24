# ギルド生息情報の検証

ギルドとダンジョンの実画面をChromiumの320px・390pxで検証する。所持金450Gのセーブで草原の情報を購入し、匿名の敵枠、全階数、討伐レシピの進捗、「レシピあり」の目印、再読込時の購入状態を確認する。井戸も購入し、スライムを討伐したセーブでは両地点でレシピの進捗が更新される。ダンジョンでは購入前後の階数表示、戦闘の再開、勝利後と次の戦闘の表示を確認する。

単体テストは、未発見ダンジョンの購入拒否、所持金不足、二重課金防止、旧セーブの互換、全世界で共通の遭遇記録、出現データの重複結合、ボスと賞金首の通常枠への混在、未設定の料金を検証。

```sh
node --test game/tests/guild-habitat.test.js
# 別プロセスで PORT=8769 node scripts/serve.cjs
NODE_PATH=/path/to/test/node_modules CHROMIUM_PATH=/path/to/chromium node game/verification/guild-habitat/browser-smoke.cjs
```

## 価格改定・還元（2026-12-25）

全123地点の現行編成を各32シードで抽選し、全戦勝利時の戦闘Gを算出。任意賞金首・希少種の追加報酬、装備売却、全滅・撤退、増収効果は未算入。20%目安、最低300 G、100/500/1,000 G単位丸め、旧価格を上限とした。price-audit.csv に旧価格・平均収入・新価格を固定。総額2,917,500 → 2,219,700 G、全完成還元1,109,850 G。

```sh
node game/verification/guild-habitat/price-audit.mjs
node --test game/tests/guild-habitat.test.js game/tests/guild-habitat-rewards.test.js
```

旧購入済みは閲覧権を維持し、実支払額が記録されていないため新価格を還元の基準にする。新規購入額は保存する。旧完成報酬受取済みは還元のみ一度受け取り可能、新規は完成素材と同時に還元する。再保存・所持金上限・未達成・未購入・重複請求をテストする。

現行ブラウザ検査は `rewards-browser.cjs`（320/390px）を使用。Save v5 learning carry browser CIでも起動し、購入UI・完成時還元・旧受取済みへの還元のみ・再読込・横幅を検証する。

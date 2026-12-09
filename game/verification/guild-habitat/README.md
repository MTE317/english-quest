# ギルド生息情報の検証

ギルドとダンジョンの実画面をChromiumの320px・390pxで検証する。所持金450Gのセーブで草原の情報を購入し、匿名の敵枠、全階数、討伐レシピの進捗、「レシピあり」の目印、再読込時の購入状態を確認する。井戸も購入し、スライムを討伐したセーブでは両地点でレシピの進捗が更新される。ダンジョンでは購入前後の階数表示、戦闘の再開、勝利後と次の戦闘の表示を確認する。

単体テストは、未発見ダンジョンの購入拒否、所持金不足、二重課金防止、旧セーブの互換、全世界で共通の遭遇記録、出現データの重複結合、ボスと賞金首の通常枠への混在、未設定の料金を検証。

```sh
node --test game/tests/guild-habitat.test.js
# 別プロセスで PORT=8769 node scripts/serve.cjs
NODE_PATH=/path/to/test/node_modules CHROMIUM_PATH=/path/to/chromium node game/verification/guild-habitat/browser-smoke.cjs
```

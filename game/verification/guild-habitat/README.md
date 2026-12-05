# #258 ギルド生息情報の検証

実際の町（`game/index.html?facility=guild`）をChromiumの320px・390pxのタッチ画面で検証。テスト専用セーブの所持金は450G。実画面で草原を100Gで購入し、全枠「？？？」・季節の表示、未発見の井戸・古城の非表示、再読込後も350Gで購入済みを確認した。その後、井戸を発見して購入済み、スライムと初遭遇、季節が冬に変わった状態をテスト専用セーブで再現し、両リストにスライムの名前と画像が出ること、冬が対象季節になること、図鑑未開示項目が隠れることを確認した。Safari実機は未確認。

単体テストは、未発見ダンジョンの購入拒否、所持金不足、二重課金防止、旧セーブの互換、全世界で共通の遭遇記録、出現データの重複結合、ボスと賞金首の通常枠への混在、未設定の料金を検証。

```sh
node --test game/tests/guild-habitat.test.js
# 別プロセスで python -m http.server 8769
NODE_PATH=/path/to/test/node_modules CHROMIUM_PATH=/path/to/chromium node game/verification/guild-habitat/browser-smoke.cjs
```

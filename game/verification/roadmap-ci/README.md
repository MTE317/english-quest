# 統合実装 R0：CI と戦利品の基準確認

基準 main：`911abfa46e39adfed18a9d618f9eb36162ff3b55`。直近 [Game Tests](https://github.com/MTE317/english-quest/actions/runs/47616767978) のテスト対象 `90e45b6` から基準までの140差分はすべて docs。最新 main のローカル全体テストで 1,154 成功・5 失敗を再現した。

| 検査 | 修正後 |
| --- | --- |
| 本番モジュールの重複URL | dungeon・loot・town-shops の取り込み先を統一。既存のURL重複検査を変更せず成功 |
| 旧の確率・個数を期待した4件 | 旧地図も現在の抽選契約、通常2〜3／強敵5〜8、御供は通常、固有別枠、2体の分布25/50/25、強敵と通常の品質を別に検査。既存の保存済み戦利品は再抽選しない |
| 全ゲームテスト | 1,159/1,159 成功（ローカル Node 24.22.3、GitHub CI は Node 22） |
| ブラウザーモジュールリンク | 109件成功 |
| [Chromium 320px・390px](browser-results.jsonl) | 実際の新規開始→川沿いの草原、途中の問題を再読込、勝利後の戦利品を再読込、帰還し装備19個を一度だけ持ち帰り、再再読込して UID を含む個体列が一致。工房・道具屋へ移動。HTTP失敗、実行例外、重複URLなし |

Safari実機・本番画面・統合後の全MAPバランスは別作業。売価・分解・戦闘の数値はR0で変更していない。

```sh
(cd game && npm test)
node --experimental-vm-modules --no-warnings scripts/check-game-modules.cjs
PORT=8781 node scripts/serve.cjs
# 別シェルで playwright-core と Chromium を使用（または @sparticuz/chromium を利用）。
CHROMIUM_PATH=/path/to/chromium node game/verification/roadmap-ci/browser-smoke.cjs
```

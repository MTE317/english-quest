# R1 大量ドロップ後の装備経済

基準main `ee554c9d1e3e1d169f6afac7a99ebf2a13e157b2`（R0/#290・CI成功）。採用値は[#284の設計](../../../docs/design/loot-economy-20261206/REPORT.md)を表示Gのまま使用。装備・強化履歴・通常ドロップ・敵報酬を遡及変更しない。付与候補と工房の効果倍率は別工程。英作文・チャンクの粉増量案は未反映。

## 確認結果

- [ゲーム全テスト](../../tests/equipment-economy-r1.test.js) 1,164/1,164、モジュール109リンク。全12★の店／工房の金額、低★分解の上限、個体別の実支払、失敗時の資源消費、保存／再読込、単品・一括の一致を検証。UID破損、在庫上限、資源不足の場合は部分更新しないことを確認。
- [Chromium 320/390px](browser-results.jsonl) で所持品2個の合成セーブから実画面操作。5Gで一括売却、40Gで強化、保存再開、40Gで数値再抽選（粉5）、D2＋実投入50%を分解で取得（欠片I×1、II×2、粉1）、再読込で重複なし。実機Safari・本番は未確認。
- [装備と素材の売却比較](paired-revenues.csv)：全45地点×4季節×16シード、2,880遠征。現行配置の戦闘・報酬関数を使い、**同じ獲得品**を旧と新の値で評価した。全勝仮定、任意賞金首・エリート・操作時間・補給・学習・取引判断なし。1地点ずつ等重み。
  - MAP1の平均では戦闘G 3,799に対し、装備を全売却する場合は15,795→536G。全分解して欠片・粉を売り切る場合は2,341→81G。売却と分解の数値は別々の処分を比較しており、合算不可。
  - 全★の同一個体を装備し続けた場合や学習込みの費用回収ではなく、装備を処分する場合の価格が下がることの確認。冒険の難易度・資金詰まり・学習との実効バランスはR8で再測定する。
- 一括分解の在庫処理は選択個体、UID、装備中・保護、素材加算を検査してから一度だけ差し替え。大量所持の表示・保存失敗・再試行の対応と端末計測はR2。

## 再現

```sh
(cd game && npm test)
node --experimental-vm-modules --no-warnings scripts/check-game-modules.cjs
node game/verification/economy-r1/compare.mjs
PORT=8782 node scripts/serve.cjs
# 別シェルで、playwright-coreとChromiumの実行ファイルを利用する。
CHROMIUM_PATH=/path/to/chromium node game/verification/economy-r1/browser-smoke.cjs
```

# 敵の分散行動：実測と採用判定

基準: main `d6cd19ff568b7fb7e9aece8e9c12a91415752ab8`。基盤は #678。個別行動回数と難易度判断はこちらの差分に分離する。**個別台帳と生データにはネタバレを含む。**

## 測定と採用条件

- 245種を実際の通常編成、季節差し替え、固定戦、賞金首護衛、闘技場から検査。通常・季節敵は1回。一次候補は1回201、2回43、3回1、4回なし。
- 現行1回と候補を固定編成・同じパーティー・同じ戦闘seed/解答列で比較。S0–S4、65/80/95%、複数編成を分離し、過去#609の合成編成は実際の到達保存と別計上。単戦はHP/MP満タン、遠征では持ち越す。
- 勝率と目標、同一seedの勝敗反転、出題数、初動被害、KO、MP・道具を比較。単腕Wilson区間は参考で、同じパーティーの相関を含む差の信頼区間ではない。少数・未観測のセルを根拠に有効化しない。
- S2/S3の勝率・消耗に大きな悪化がないことは必要条件で、十分条件ではない。別seed、同一編成に複数候補が出る場合、遠征の補給、闘技場のジョブ解放、予告と行動妨害の頻度を別確認。配置、スキル構成と役割が追加の行動枠に合わなければ維持。
- 一律弱体化は行わない。危険な重複行動や早期の解放難度悪化が残るなら、4回や一括能力変更ではなく行動枠の維持を優先する。

## 再現手順

アーカイブ取得・入力選別は [STEP5の取得手順](../../../game/verification/difficulty-step5/snapshot-method.md) を参照。自然な履歴を持つJSONL/GZip保存状態を渡す。最初の5種（予備比較で悪化）は試行を倍にする。

```sh
node game/verification/enemy-action-count-audit.mjs
for i in $(seq 0 7); do
  node game/verification/enemy-action-count-calibration.mjs "$i" 8 8 screen replay.jsonl.gz > "screen-$i.jsonl"
  node game/verification/enemy-action-count-calibration.mjs "$i" 8 8 holdout replay.jsonl.gz > "holdout-$i.jsonl"
done
cat screen-*.jsonl > screen.jsonl
cat holdout-*.jsonl > holdout.jsonl
node game/verification/enemy-action-count-report.mjs decision.json screen.jsonl holdout.jsonl
```

[遠征と闘技場](../../../game/verification/enemy-multi-action/README.md) は合法な経路・資料・資源に限定する。個別候補を指定した連戦の後に最終判定を行う。

**現時点では検証中。設定の変更は未適用。**

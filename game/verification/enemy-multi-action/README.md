# 分散行動：遠征・闘技場のペア検証

同じ自然進行スナップショット、行動方針、試行シードから、全敵1回／巡と個別候補を別セッションで比較する。本番のマスターは変更しない。指定がなければ #678 の44種一次案を用いる。最終候補を再確認する際は `--counts <敵IDから行動回数へのJSON>` を渡す。独立シードで再実行する際は `--salt` を変更する。

```sh
node game/verification/enemy-multi-action/route.mjs \
  game/verification/difficulty-step14/controlled-snapshots.jsonl.gz \
  game/verification/difficulty-step15/recovery-snapshots.jsonl.gz \
  --accuracy 65,80,95 --seeds 8 --salt 6780601 --limit 2 > route-pairs.jsonl
node game/verification/enemy-multi-action/route-report.mjs route-pairs.jsonl > route-summary.json
```

STEP5 の再取得用手順は [スナップショットの取得](../difficulty-step5/snapshot-method.md)。選定済みの `replay.jsonl.gz` も入力できる。日誌なしに限定し、★・S段階・行動方針・編成の各群で、異なる自然進行シードを最大 `--limit` 件使う。未観測段階は補完しない。実際に解放された出発点から到達できる最大2地点を選ぶ。候補が出現する代表地点に絞って消耗を比較するには、`--mode route --focus` を指定する。対象地点に対照の戦闘しか出ない試行も除外しない。出発費用、事前の所持品、戦闘間のHP/MP、全滅、帰還はSTEP5既存のゲーム処理と方針を使用する。敵が候補になったルートか否かを別記する。経路上で発生する賞金首の挑戦はこの確認では行わない。

闘技場は各階級の難度を切り離すため、それ以前の階級のみクリア済みとして解放判定し、同階級が未攻略の保存データを使う。編成がその条件で使えない場合は除外する。HP/MP満タン開始、通常の所持品のみ、回答の正誤を擬似乱数で再現し、勝利時のみ実際の報酬関数を呼び、再取得できないことを確認する。前段からの敗北による到達遅延や、ブラウザ上の教材出題・UIは別の確認が必要。

集計は勝率、勝敗が反転した同一シード数、タイムアウト、ボス到達・勝利、資源と問題数の中央値・P90。Wilson区間は各腕の参考値であり、同じ保存系列からの関連性やペア差の不確実さを表す区間ではない。異なる系列数と未観測条件を併記する。公開報告には個別の敵や攻略情報を記載しない。

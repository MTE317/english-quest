# Fixed equipment / magic stone release acceptance (★1–3)

新規セーブの実行経路、素材・装備の取得と持ち帰り、魔石制作・装着、進行中保存の安全性を確認する。固定方策の試行であり、勝率調整・難易度確定のための全★/全組合せの検証ではない。全て合成テストセーブで、ユーザーのセーブは参照していない。

## 自然進行

全て実際の戦闘・報酬・装備ドロップ・ゴールド・AP・素材・制作取引を使用。無料装備や解放付与なし。統合プレビュー（#980, #981 初版、#982 と切替前の検証ブランチ）3独立系列。最終地域ボス★3を倒すか100遠征/420戦で打切り。

| 正答率・方策 | 遠征 | 戦闘 | 勝利 | 出題 | 全滅 | 魔石制作 | 到達・最終地域ボス | 終了Lv |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| 100% 標準 alpha |80|283|246|2944|37|6|★3・★3|28|
| 90% 積極 beta |96|332|322|3440|10|6|★3・★3|28|
| 80% 標準 gamma |100|361|325|4174|36|6|★3・★2（打切り）|29|

計976戦・10,558問、魔石18個を実制作。全系列★3通常地点の踏破成功。★3地域ボス成功2/3、未完了1は打切り。独立試行3本につき一般化しない。

最終切替ツリー（a3381893 のツリー7d7f2705、テストのみ後続更新）で別の新規2系列を15遠征まで短期確認：100% 49戦42勝514問、80% 47戦40勝534問。両方実際の素材で合計3魔石を制作。全5系列で処理例外や出題 watchdog は発生しなかった。序盤の難度を一律に下げる変更はなし。

既存の取得済み戦力による別試行（alpha Lv23、gamma Lv21、同一状態から）では、★3連戦の同条件3試行で1回踏破、2回は6・7戦勝利後に全滅。成功時装備19個持ち帰り。別の同一状態で2戦勝利後の既所持帰還の羽使用によって装備6個・5個を保持し、町の装備推薦が正常に働く。全部の遠征が簡単なわけではないが、継続不能を示す結果ではない。戦術・消耗による差は試遊後の評価対象。

## 再現・証拠

`results/summary.json` に各条件と実行した Git ツリー SHA・raw SHA256。JSONL（gzip）は各遠征の実測結果、追加実戦試験の JSONL とシミュレータ生成された到達状態も保存。比較用の敵/地点 ID 等を含む開発者用データ。

```
FIXED_RELEASE=1 PROFILE=standard MAX_TRIPS=100 MAX_BATTLES=420 node game/verification/step2-simulation/campaign.mjs 1 alpha
FIXED_RELEASE=1 PROFILE=advanced MAX_TRIPS=100 MAX_BATTLES=420 node game/verification/step2-simulation/campaign.mjs .9 beta
FIXED_RELEASE=1 PROFILE=standard MAX_TRIPS=100 MAX_BATTLES=420 node game/verification/step2-simulation/campaign.mjs .8 gamma
FIXED_RELEASE=1 PROFILE=standard MAX_TRIPS=15 MAX_BATTLES=70 node game/verification/step2-simulation/campaign.mjs 1 exact100
FIXED_RELEASE=1 PROFILE=standard MAX_TRIPS=15 MAX_BATTLES=70 node game/verification/step2-simulation/campaign.mjs .8 exact80
```

最初の3本は pre-final 統合プレビューの結果であり、最終コードと同じと扱わない。`summary.json` の engineTrees を照合する。到達状態診断は `earned-*.checkpoint.json.gz` を別ディレクトリに展開し `alpha.checkpoint.json`/`gamma.checkpoint.json` に改名、`EQ_EARNED_DIR=そのディレクトリ/ EQ_ROOT=検証対象repo` で `earned-long.mjs`, `earned-short.mjs`, `earned-gamma.mjs` を実行する。ファイルの上書きを避けるため実験ごとに別ディレクトリを使用。

## ブラウザと回帰

最終ツリー: 固定装備の公開初期化テスト（旧 v5 を保持、キャンセル、明示削除、新規品質+0、学習/日誌/詠唱維持）、390px新規遠征3戦32問、帰還装備7UID一度のみ、質問中と町で再読込。320/390/1280px実制作・装着解除・売却・分解・保護・学習維持。重点110/110、モジュール267、重複モジュール要求0。統合プレビュー追加：保存・技能850件UI・学習エラー再試行・ギルド・闘技場・町/地図・旧強化撤去表示、いずれも正常。変更後 UI3/UI4 3幅、STEP11 390pxの実遠征・帰還成功。CIはコミット単位で別途確認する。

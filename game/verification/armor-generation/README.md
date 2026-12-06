# 防具・マント・装飾品の個別定義：統合台帳

初回基準 main: `3cfe23596c3d31716d72e414c9409d32b712b368`（#334で土台を統合）。入手経路の基準 main: `8eb9e6f8d82df761c6ac1b71121d62c4e65f922b`。設計正本は [#301 の成果物](../../../docs/design/armor-cloak-accessories-20261206/INTEGRATION.md)。

| 段階 | 状態・受入条件 |
| --- | --- |
| 1. データ・個体世代・計算 | 506件（旧ID 497＋追加9）の定義を検証して読み込む。既存の付与世代2とは独立した個体世代1。世代未記録の個体に新基礎値を適用しない。適性・品質・数値強化とHP/MP、既存盾を別処理し、装備比較は実戦と同じ基礎値から算出。 |
| 2. 入手と工房 | 試験世代へ接続。初期配布、通常ドロップ、固有枠、制作、任意の全再付与、勝利時と倉庫の個体別表示。#318の個数、部位確率、武器・盾の既存強敵確率は維持。旧遠征は開始世代のまま。 |
| 3. 統合検証 | 新旧セーブ、複数UID、旧遠征再開・全滅復元、新規遠征の開始時世代を回帰テストに追加。MAP1〜5通しを新旧同条件で測定中。★6・7の供給、保存容量と実機操作は追加確認。 |
| 4. 公開 | 未実施。表示と実戦、獲得と保存を検証し、PRでレビューできる状態にする。自動マージ・本番反映なし。 |

データには93件の制作候補と強敵5件の変更も収録するが、段階1は直接入手を変更しない。#302で修正済みの15レシピは供給比較まで稼働素材を保持し、#301案を比較用に記録する。既存の調合6件には手を加えない。強敵の既存候補は周辺確率を保持し、不成立枠だけから新候補を割り当てる。

```sh
node scripts/build-armor-equipment.mjs --check
node --test game/tests/armor-equipment-generation.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
(cd game && npm test)
```

試験だけ有効化する場合は、同じseedと準備方針で次の2本を比較する。`data/equipment_rules.json` の公開設定は 0 のまま。

```sh
for armor in 0 1; do
  EQ_ARMOR_PREVIEW=$armor EQ_ECONOMY_POLICY=build EQ_RECOVERY_RESERVE=party \
    EQ_SHIELDS=1 EQ_MODE=legal EQ_SAMPLES=1 EQ_SEASONS=spring,summer,autumn,winter \
    EQ_ACCURACIES=.70,.85,.95 node game/verification/world-progression-v2/measure.mjs /tmp/armor-$armor.json
done
```

公開候補72件を実際の工房レシピから選び、現在の遠征経路・敵報酬・エッセンス変換で供給を照合：

```sh
node game/verification/armor-generation/verify-sources.mjs
```

MAP1〜5に72/72件の全素材取得経路がある。18件は季節または任意地点・賞金首に依存する素材を1種類以上含む。★6は9件、★7は10件。到達できることと、全員に配る量を短時間で集められることは別。

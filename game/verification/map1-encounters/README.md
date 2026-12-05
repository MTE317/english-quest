# MAP1敵編成・賞金首 v1.2 の実装確認

- [設計正本](../../../docs/specs/map1-encounters.md)の9地点、通常123編成・季節36派生、固定3戦、賞金首3種。49種すべての固定Lv・妨害・回復・状態異常タグを実装と照合する。既存素材・既存敵の能力・ダンジョンの出口を変更しない。
- 賞金首の抽選は入場時で、対象になった通常戦でのみ選択できる。実際に挑戦したときにのみ図鑑の遭遇を記録する。見送りは戦闘番号を消費しない。逃走後の敵は保存した構成の初期状態で、全回復して再戦する。
- 通常素材・レア素材の未確定の割り当ては未実施。新規敵の能力・技倍率・EXP/APと既存3種への初回固定報酬値は検証用の仮値。賞金と固有素材は仕様の初期値を使い、固有素材のレシピ・売値は設定しない。
- 更新前のMAP1遠征は別のダンジョンへ進んでも旧編成・旧ボス戦を維持し、帰還後の遠征から新編成になる。設計データのIDと実行JSONの編成はテストで照合。賞金首の御供は実行中の当該区間に基づき、同じ種を再提示しない。図鑑・ギルドでは `data.worldRoutes.nodes[].habitat` の `{id,season}` を実際の生息候補として使う。
- [ブラウザ4ケース](browser-results.jsonl)：Chromium 320/390pxで、草原の賞金首を見送り通常戦へ進む・花咲く丘のオベロンの保存済み編成へ再戦する、双方の選択画面を再読込して確認。戦闘前までの勝利と逃走をテスト用セーブで用意。実機Safariは未確認。

## 予備の戦闘シミュレーション

[測定値](balance-smoke.json)は7経路×3正答率×4季節×4シードで336回、加えて育成済みの谷48回。賞金首は見送り。正答率80%の新規直行はMAP2街道16/16・旧道10/16・花咲く丘8/16、MAP4野原10/16、MAP5井戸16/16。谷・古城の新規直行は0/16。谷の育成済み条件ではLv8/12/16の各16回すべて勝利（装備・APは検証スクリプトの人工条件）。追加賞金の経済・全職編成・町の立て直し・育成済み古城は本試算では未検証。

```sh
python3 docs/specs/map1-encounters.verify.py
node --test game/tests/world-map1.test.js
EQ_SAMPLES=4 EQ_RESULT=/tmp/map1-encounter-sim.json node game/verification/world-map1/measure.mjs
# 別プロセスで python3 -m http.server 8769
NODE_PATH=/path/to/test/node_modules CHROMIUM_PATH=/path/to/chromium node game/verification/map1-encounters/browser-smoke.cjs
```

# MAP5全9地点の敵行動と、MAP1〜5の接続完了
基準はMAP4公開 `517fbc9446c4b7436fa085dc2adbcaba111194f9`。並行の治療文言PR #571 を取り込んだ `45864c1e2656b48ac67fe05d82da6c77a54d71b7` で回帰を再確認。MAP5は通常39・強敵4・賞金首4・中ボス3・地域ボス3・任意ボス1の54種。#520/#522/#524/#526。新規遠征の世代7で全45地点・敵236種の行動定義を網羅。旧遠征は保存した世代・行動予約のまま。敵能力/Lv・属性・状態耐性・編成・報酬・味方と装備は維持。

- バスティオンは炉心出力0〜2を蓄積し、足りれば優先予約で2消費。MPが足りない手番では出力は残す。解除で除去され、麻痺で実際に行動できなかった時も0。予約成功の後の再読込・解放で二重に消費しない。
- ヴェルティグのDEF/RESの構えは排他、成功した新しい構えに切り替える。アーコンの重力圧は3対象行動のSPD低下（基本付与率85%）で行動順だけに影響。追加手番や新状態異常は作らない。
- アズラヴェルはHP70%・35%の閾値を1回ずつ（または飛び越して）移行。序盤の障壁、中盤以降の短期呪い、終盤の初回優先予告を分離。HP/MP・状態異常・CDはリセットせず、回復で逆行しない。出撃時の相性は維持。ヌロクスの物理代替は#522で比較候補のため対象外。既公開のオルテス通常の対象2は優先。
- MAP1〜4に既に適用済みの範囲・世代はそのまま。1MAPに1本のPRにまとめ、旧セーブの初期化・装備試遊フラグの切り替えは行わない。

```sh
node --test game/tests/enemy-tactics-map5.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
TACTICS_REVISION=7 TACTICS_SITES="$(jq -r '.nodes|keys[]|select(startswith("map5_"))' data/world_enemy_redesign.json | paste -sd,)" node game/verification/enemy-tactics-rollout/map-rollout.mjs 4 --bounty --raw
npm --prefix game test
```
再生は地点までの旅を省いた比較用入口から行う。下位★レア+3固定と代表ボスの単離比較を使い、自然攻略・装備調達・所要時間とは分ける。CIと比較合格後、公開では隔離ブラウザーの新規出発、再読込とMAP5実行プロファイルを確認する。

## 独立ボス・到達相当の対照
四季×6シード、正答率65/80/95%の各24戦、満タン・同★レア+3。旧→設計値→最終調整の勝数は、バスティオン1/1/4→13/23/24→4/10/14、ヴェルティグ0/0/0→5/7/18→0/3/8。バスティオンは通常0.817→0.92・横薙ぎ0.588→0.90（CD2→1、重み30）にして、出力の蓄積・解除・消費は変えない。ヴェルティグは防護を排他にしたまま、掃討0.85→1.05・重み30、物理・術式防護は各重み20。準備済み固定戦での勝数差は残る。
入口からの廃工廠・古代都市の心臓（各正答率旧新16遠征）の踏破は旧0/0/0→新0/0/1、旧0/0/0→新0/0/0。アズラヴェル固定戦（Lv48、★7レア+3）は0/0/4→0/0/7で、設計どおり。敵や装備の基礎値はいずれも変更せず、現実の装備収集・自然到達とは区別する。

```sh
TACTICS_REVISION=7 TACTICS_SITES=map5_abandoned_foundry TACTICS_FLOOR=4 TACTICS_ONE_BATTLE=1 TACTICS_LEVEL=32 TACTICS_GEAR_STAR=5 node game/verification/enemy-tactics-rollout/map-rollout.mjs 6 --raw
TACTICS_REVISION=7 TACTICS_SITES=map5_ancient_city_heart TACTICS_FLOOR=3 TACTICS_ONE_BATTLE=1 TACTICS_LEVEL=36 TACTICS_GEAR_STAR=6 node game/verification/enemy-tactics-rollout/map-rollout.mjs 6 --raw
TACTICS_REVISION=7 TACTICS_SITES=map5_sector_zero TACTICS_FLOOR=10 TACTICS_ONE_BATTLE=1 TACTICS_LEVEL=48 TACTICS_GEAR_STAR=7 node game/verification/enemy-tactics-rollout/map-rollout.mjs 6 --raw
```

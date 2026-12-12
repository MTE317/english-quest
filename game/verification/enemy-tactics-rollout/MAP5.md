# MAP5全9地点の敵行動と、MAP1〜5の接続完了
基準 `517fbc9446c4b7436fa085dc2adbcaba111194f9`。MAP5は通常39・強敵4・賞金首4・中ボス3・地域ボス3・任意ボス1の54種。#520/#522/#524/#526。新規遠征の世代7で全45地点・敵236種の行動定義を網羅。旧遠征は保存した世代・行動予約のまま。敵能力/Lv・属性・状態耐性・編成・報酬・味方と装備は維持。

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

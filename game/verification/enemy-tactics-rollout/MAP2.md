# MAP2全9地点に敵行動刷新を適用
基準 `91023eef1750cb75a636e13b7e9e42a96e6fa54b`。新規遠征の世代4。通常32、季節6、賞金首4、中ボス2、地域ボス4の計48種。#520/#522/#526。#524強敵はこのMAPにいない。既存遠征のテーブル・予約、MAP1の公開済み世代、MAP3以降の同ID、編成・敵基礎値・Lv・耐性・報酬・味方・装備は維持。

- ノクス・ヴァルストームの沈黙時の物理代替は通常攻撃の枠だけ。MP0、打撃0.65、単体。オベロンの物理代替は本確定のない候補として維持。
- グランドル/ナグラス/ガルドの予告を確認。単体は最低HP割合で予約、全体は解放時に有効対象を決める。
- シルヴァンはHP60%以下で自己最大HP15%回復、MP6、CD3、2回。呪いがある場合は不可。火傷時半減は#520で比較候補のため追加しない。
- バルクの技は#520を採用するが、通常攻撃はmainに既にある王門手前の単体化が優先される。#520の全体化を再導入して既存難度調整を消さない。
- 台帳上の相性変更候補は今回の対象外につき反映しない。

再現:
```sh
node --test game/tests/enemy-tactics-map2.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
TACTICS_REVISION=4 TACTICS_SITES="$(jq -r '.nodes|keys[]|select(startswith("map2_"))' data/world_enemy_redesign.json | paste -sd,)" node game/verification/enemy-tactics-rollout/map-rollout.mjs 6 --bounty --raw
npm --prefix game test
```
地点入口に同一6人を配置する合成条件（自然到達、装備調達、最適編成の実測ではない）。公開はCI・比較を確認後。次にMAP3全体を別PRにする。

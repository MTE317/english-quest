# MAP4の敵行動を全9地点・47種に反映
基準 `6ae19b4e2b8c89bb2c785d8b598f3975037434e5`。通常31、強敵6、賞金首4、中ボス2、地域ボス3、任意ボス1。#520/#522/#524/#526。世代6で新しく出発した場合のみMAP4の該当地点で有効。開始済み遠征、他MAP、敵の能力/Lv・相性・編成・報酬・味方・装備は現行のまま。

- オリオンは最大HP12%・3行動の障壁、MP5・CD3・2回まで。有効中は再詠唱せず、戦闘ダメージの吸収と解除に対応。先行公開済みの通常攻撃の対象数は各地点の現行調整を優先。
- カエロスはHP60%で光から風の技へ移行。リュザンはHP50%で雷の魔法通常・後半予告を解禁し初回だけ優先。沈黙時は物理通常へ。HP・MP・状態異常・CDはリセットしない。途中回復しても段階を戻さない。カエロスの耐性入れ替えは行動外なので今回行わない。
- アステルの回復は50%以下、最大HP18%・2回・呪い対象外。バルークは火傷を見てから次の手で追撃。ザイグ、オリオンなど既公開の通常攻撃範囲の限定を意図せず元に戻さない。

```sh
node --test game/tests/enemy-tactics-map4.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
TACTICS_REVISION=6 TACTICS_SITES="$(jq -r '.nodes|keys[]|select(startswith("map4_"))' data/world_enemy_redesign.json | paste -sd,)" node game/verification/enemy-tactics-rollout/map-rollout.mjs 4 --bounty --raw
npm --prefix game test
```
地点ごとの入口に同じ6人と下位★レア+3を用意した対照。現実の自然到達・装備調達を測るものではない。比較と最終CI後に公開確認する。

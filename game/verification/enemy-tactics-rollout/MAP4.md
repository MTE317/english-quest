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

## 対照試験
四季×4シード×正答率3×9地点×2世代＝864遠征。各セル旧新16。踏破数の差は最多3件（雷鳴の尾根、80%で1→4）。始祖竜の巣・天蓋の祭壇は下位★の固定条件では双方とも未踏破。最大の平均戦闘巡差0.81、連続行動不能は最大2。祭壇の80%でオリオンに着いたHP/MPは旧82.47%/74.00%、新81.53%/73.42%、どちらも討伐0/16。自然攻略の実測ではない。

満タン・Lv31/33/38・下位★5レア+3でボスだけを分離。正答率65/80/95%、各20戦の勝数はオリオン旧1/2/4→新0/2/10、カエロス旧1/2/3→新1/2/9、リュザン旧0/0/0→新0/0/1。#520案からオリオンの星門の反撃0.85→0.92、カエロスの光翼／風翼拡散0.70→0.80のみ調整。力押しの極端な短縮を抑え、障壁・段階の性格は維持した。95%の個別戦は差が残り、結果を明示する。ボス基礎能力・相性は調整していない。

```sh
TACTICS_REVISION=6 TACTICS_SITES=map4_firmament_altar TACTICS_FLOOR=3 TACTICS_ONE_BATTLE=1 TACTICS_LEVEL=31 TACTICS_GEAR_STAR=5 node game/verification/enemy-tactics-rollout/map-rollout.mjs 5 --raw
```

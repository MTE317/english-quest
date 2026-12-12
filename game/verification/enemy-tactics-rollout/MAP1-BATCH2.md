# MAP1敵行動 第2弾：木漏れ日の小道・森境の旧道・花咲く丘

基準 main: `8dfdad9b97bff57300ec9bddb075cbbc6192f0bc`（第1弾[#563](https://github.com/MTE317/english-quest/pull/563) 公開後）。
03・04・06の計22種。#526 から通常/季節、#522 からアルミラージ/オベロンを適用。この範囲に#524の強敵、#520の固定ボスなし。オベロンの沈黙時物理代替は#522で候補扱いのため、今回は現行どおり魔法停止のみ。味方と敵の能力・Lv・弱点・耐性・出現編成・置換率・報酬は維持。

- 第2弾公開後の新規遠征（世代2）だけ、3地点の行動を差し替える。世代1の遠征から途中で3地点に進んだ場合は旧行動。世代1以前と他地点の同じ敵IDは変更せず、草原・井戸は第1弾の効果を維持する。
- 代表：オベロンの花の祝福（55%以下の味方に最大HP24%、MP4、CD2、2回、呪い対象不可）、ノクスルの狙撃、夏季・秋季個体の置換後の技、睡眠/混乱・回復/耐魔支援。
- 未公開。実戦比較・公開後再確認の結果を追記してからマージする。

```sh
node --test game/tests/enemy-tactics-map1-batch2.test.js game/tests/enemy-tactics-rollout.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
npm --prefix game test
```

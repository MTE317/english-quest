# MAP1 敵行動刷新：残り4地点
基準 `ac8ca69c695d87f99dae0f6868740c0b4a3502c8`。公開済みの #563・#565 を維持して、古い街道（08）、羽音の野原（13）、獣群の谷（14）、荊冠の古城（15）を一つのPRにまとめる。新規遠征の世代3のみを対象とし、既存遠征の世代と戦闘予約を保存する。MAP2以降・編成・Lv・耐性・基礎能力・報酬・味方・装備は変更しない。

- #526 通常・季節個体を各地点に接続。#524 鉄牙のボルガは全体通常攻撃。#522 オベロンは既公開と同じ、グリムガルは出血→追撃。#520 モルドレッドはDEF強化と次巡末の全体予告、荊冠王は束縛・短期呪い→追撃。
- 荊冠王の呪いは3対象行動・戦闘内のみ。既存の呪いの99行動・持ち越しは変更しない。呪い付与後、少なくとも味方コマンド1回が条件。判定倍率は実際に受ける味方の状態を参照。
- オベロンの沈黙時物理代替は#522では候補で、既存の沈黙挙動を維持。
- 比較は地点入口を指定し、既定6人・同じ武具、現行／新行動を比較する。★1は初期装備、★3/5は各階層データの中間Lvと一つ下の★で公開候補内のレア+3装備を使う。入手・費用・自然到達を実測した条件ではない。各戦／各地点の敵Lv、基礎値、出現枠は実運用データを使う。

```sh
node --test game/tests/enemy-tactics-map1-complete.test.js game/tests/enemy-tactics-map1-batch2.test.js game/tests/enemy-tactics-rollout.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
node game/verification/enemy-tactics-rollout/map-rollout.mjs 8 --bounty --raw
npm --prefix game test
```

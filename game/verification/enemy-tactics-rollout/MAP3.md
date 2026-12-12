# MAP3全9地点の敵行動を刷新
基準 `0237dc078a9c90e35b2128d09cf5a40db824f18f`。通常34、強敵1、賞金首4、中ボス2、地域ボス4の45種。#520/#522/#524/#526。新規遠征の世代5で対象地点だけ切替。MAP1〜2の公開済み地点、進行中遠征、MAP4〜5、敵の付随データ、味方スキル・装備は維持。

- ネプトスがHP60%以下かつ2巡以降で大津波を初回だけ優先。予告時にMPと初回優先枠を消費し、保存・再開後も二重払いしない。以後は重み10で再抽選。元の能力・相性・形態は変更しない。
- トリトンの単体三叉槍は1.35倍合計。1回のダメージ解決を3つの表示に配分。防御・反撃・EX・状態異常の判定は増やさない。
- ネリスの短期呪いと、味方が一度行動した後に使う条件追撃。ネリス・セレーネの沈黙時の物理通常を追加。デルギス・モルラの沈黙時代替は#522で比較候補なので未採用。
- #524の真珠殻クラヴは自己DEF強化とすぐ出す大技で、追加予告は設けない。耐性の設計候補は今回変更なし。

## 再現
```sh
node --test game/tests/enemy-tactics-map3.test.js
node --experimental-vm-modules scripts/check-game-modules.cjs
TACTICS_REVISION=5 TACTICS_SITES="$(jq -r '.nodes|keys[]|select(startswith("map3_"))' data/world_enemy_redesign.json | paste -sd,)" node game/verification/enemy-tactics-rollout/map-rollout.mjs 5 --bounty --raw
npm --prefix game test
```
比較は同一6人を指定の地点入口に置く試験。自然到達・装備調達を再現するものではない。公開前に最終CIと比較を、マージ後に公開版の新規出発と対象MAPの行動を確認する。

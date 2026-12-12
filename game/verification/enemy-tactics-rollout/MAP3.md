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

## 蒼海の宮殿の個別比較
四季×8シード・65/80/95%、各32戦。Lv18・★3レア+3・満タンのトリトン固定戦は旧8/14/22勝、#520そのまま32/32/32勝。通常単体・三叉槍単体3表示・薙ぎ3人の役割は維持し、通常1.05／重み25、三叉槍の合計1.70／重み35、薙ぎ1.10／重み40／CD1に調整すると18/24/29。旧版より単戦は取り組みやすいが、下位★装備で入口からの消耗込み（各20遠征）ではトリトン勝数0/0/1→0/0/4、宮殿踏破は全条件で0→0。
Lv20・★4レア+3・満タンのネプトス固定戦は旧2/8/18勝、#520そのまま1/2/10勝。初回優先とHP条件を変えず大津波の威力1.056→0.95で1/5/14勝。敵能力・報酬・編成には触れていない。満タン固定戦と遠征は別の比較。

```sh
TACTICS_REVISION=5 TACTICS_SITES=map3_ocean_palace TACTICS_FLOOR=3 TACTICS_ONE_BATTLE=1 TACTICS_LEVEL=18 TACTICS_GEAR_STAR=3 node game/verification/enemy-tactics-rollout/map-rollout.mjs 8 --raw
TACTICS_REVISION=5 TACTICS_SITES=map3_ocean_palace TACTICS_FLOOR=6 TACTICS_ONE_BATTLE=1 TACTICS_LEVEL=20 TACTICS_GEAR_STAR=4 node game/verification/enemy-tactics-rollout/map-rollout.mjs 8 --raw
```

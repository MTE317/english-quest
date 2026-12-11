# English Quest｜★1〜7 マント・アクセサリー再設計（140件・第1案）

重量0、マント1枠、アクセサリー2枠（同種可）を維持。検証台帳の通常候補127件＋別枠公開13件。別枠はすべてが敵固有品とは限らない。実際の取得経路は公開設定と世代を確認。main、既存セーブ、公開フラグは変更しない。

## 基本性能と強化

標準指輪STR・腕輪DEX＝4/8/13/19/26/34/43、首飾りHP＝14/28/43/60/80/104/130、お守りMP＝6/11/17/24/32/41/52。マントはDEFなし、RES＝防具基礎値×0.25、SPD＝同×0.024（切上げ）。専門品は標準の75〜85%を初期値にし、単独耐性品および相反耐性のアクセサリーは75%切捨て（最低1）、追加で75%を掛けない。マントは同じ基本性能の型だけ同倍率。暁祷のストールはRES0.16・MAG0.08・MP0.08の個別型。指輪のDEX/MAGへの振替は元の指輪の強化曲線を使う。既存のレアリティ補正・強化増分・次★補間を維持し、銘柄係数は1回だけ適用。切上げで差が消える専門品は基礎1以上の差を確保。旧装備に強制移行しない。

## 固定効果と状態異常

固定効果は原則1〜2件。既存属性耐性の正負は保存。新固定のポルニルの花粉指輪（暗闇3%）、暴風の腕輪（出血4%）は通常攻撃専用、既存の武器・装飾品のランダム付与と共通判定。現在の同一異常合算の公開設定は別途確認し、上限超過・重複判定やボス耐性を試験する。強力な行動不能系の固定追加は保留。MNDの直接固定追加は行わず、既存ランダム上限と回復杖の差を維持。無属性耐性2品は既存固定専用経路が機能することを要検証。旧制作効果・固有候補と新固定効果を無条件に合算しない。

## 個別台帳

基礎はコモン+0相当。重量はすべて0。固定効果キーは既存内部名、%系は既存registry単位。別枠は入手の確認対象。

## ★1（25件）

### マント

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cloak_t2／旅人の雨外套 | RES+4、SPD+1 | — | 標準 | 防具式；— |
| cr1_cloak／夜翼のマント | RES+3、SPD+1 | FIRST_SPD+12 | 初動 | 防具式；固定化キーを新抽選から除外 |
| dr1_water_cloak／水除けの外套 | RES+3、SPD+1 | ELEM_RES:water+8 | 水耐性 | 防具式；— |
| nd_snow_hare_cloak／ネヴェルの雪毛マント（別枠） | RES+3、SPD+1 | FIRST_SPD+7、EVA+3 | 初動回避 | 防具式；別枠公開・実入手確認 |

### 指輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cr1_ring／小鬼の指輪 | STR+3 | NORMAL_DMG+6 | 通常攻撃 | ring系列×0.75・STR；— |
| craft_resist_elem_res_slash／刃除けの指輪 | STR+3 | ELEM_RES:slash+8 | 個別耐性 | ring系列×0.75・STR；— |
| craft_resist_status_res_blind／明視の指輪 | STR+3 | STATUS_RES:blind+12 | 個別耐性 | ring系列×0.75・STR；— |
| ring_t2／赤銅の指輪 | STR+4 | — | 標準 | ring系列×1・STR；— |
| nd_pollen_ring／ポルニルの花粉指輪（別枠） | STR+3 | VS_STATUS:blind+8、STATUS_ON_HIT:blind+3 | 暗闇連携 | ring系列×0.75・STR；新固定・通常攻撃時のみ・重複検証；別枠公開・実入手確認 |

### 腕輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| bracelet_t2／革紐の腕輪 | DEX+4 | — | 標準 | bracelet系列×1・DEX；— |
| cr1_bracelet／前歯の腕輪 | DEX+3 | CRT+2 | 会心 | bracelet系列×0.75・DEX；— |
| craft_resist_elem_res_pierce／刺突守りの腕輪 | DEX+3 | ELEM_RES:pierce+8 | 個別耐性 | bracelet系列×0.75・DEX；— |
| craft_resist_status_res_paralysis／しびれ除けの腕輪 | DEX+3 | STATUS_RES:paralysis+12 | 個別耐性 | bracelet系列×0.75・DEX；— |

### 首飾り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cr1_necklace／毒傘の首飾り | HP+12 | VS_STATUS:poison+7 | 毒連携 | necklace系列×0.8・HP；— |
| craft_resist_elem_res_blunt／打ち守りの首飾り | HP+10 | ELEM_RES:blunt+8 | 個別耐性 | necklace系列×0.75・HP；— |
| craft_resist_status_res_poison／毒傘の首飾り・毒 | HP+10 | STATUS_RES:poison+12 | 個別耐性 | necklace系列×0.75・HP；— |
| dr1_mana_necklace／清泉の首飾り | HP+10 | MP+4 | 継戦 | necklace系列×0.7・HP；— |
| necklace_t2／木珠の首飾り | HP+14 | — | 標準 | necklace系列×1・HP；— |

### お守り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| charm_t2／木彫りの護符 | MP+6 | — | 標準 | charm系列×1・MP；— |
| cr_field_satchel／薬師の匂い袋 | MP+5 | HEAL_RECEIVED+7 | 被回復 | charm系列×0.75・MP；— |
| cr1_charm／どんぐりのお守り | MP+5 | HEAL_RECEIVED+6 | 被回復 | charm系列×0.75・MP；— |
| craft_resist_elem_res_dark／闇除けの護符 | MP+4 | ELEM_RES:dark+8 | 個別耐性 | charm系列×0.75・MP；— |
| craft_resist_status_res_silence／薬師の匂い袋・沈黙 | MP+4 | STATUS_RES:silence+12 | 個別耐性 | charm系列×0.75・MP；— |
| nd_squirrel_charm／スクルの木の実のお守り（別枠） | MP+5 | RES+2、HEAL_RECEIVED+5 | 耐久 | charm系列×0.8・MP；別枠公開・実入手確認 |
| u_almiraj_pin／月兎の角留め（別枠） | MP+4 | ELEM_RES:pierce+15、ELEM_RES:slash-12 | 刺突対策 | charm系列×0.75・MP；別枠公開・実入手確認 |

## ★2（37件）

### マント

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cloak_t4／石路の肩布 | RES+7、SPD+1 | — | 標準 | 防具式；— |
| cr_rook_mantle／月鴉の肩掛け | RES+6、SPD+1 | ELEM_RES:dark+15、ELEM_RES:light-12 | 闇対策 | 防具式；— |
| cr2_cloak_winter／凍て霊のマント | RES+6、SPD+1 | ELEM_RES:ice+15、ELEM_RES:fire-12 | 氷対策 | 防具式；— |
| draft_florula_cloak／花香の外套 | RES+6、SPD+1 | VS_STATUS:poison+15 | 毒連携 | 防具式；— |

### 指輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cr2_ring／盗賊の指輪 | STR+7 | FLEE+9 | 撤退 | ring系列×0.8・STR；— |
| craft_resist_elem_res_light／光守りの指輪 | STR+6 | ELEM_RES:light+10 | 個別耐性 | ring系列×0.75・STR；— |
| craft_resist_elem_res_wind／風除けの指輪 | STR+6 | ELEM_RES:wind+10 | 個別耐性 | ring系列×0.75・STR；— |
| craft_resist_status_res_bind／解縛の指輪 | STR+6 | STATUS_RES:bind+14 | 個別耐性 | ring系列×0.75・STR；— |
| craft_resist_status_res_burn／火傷除けの指輪 | STR+6 | STATUS_RES:burn+14 | 個別耐性 | ring系列×0.75・STR；— |
| craft_resist_status_res_confusion／正気の指輪 | STR+6 | STATUS_RES:confusion+14 | 個別耐性 | ring系列×0.75・STR；— |
| craft_resist_status_res_doom／運命守りの指輪 | STR+6 | STATUS_RES:doom+10 | 個別耐性 | ring系列×0.75・STR；— |
| ring_t4／刻鉄の指輪 | STR+8 | — | 標準 | ring系列×1・STR；— |

### 腕輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| bracelet_t4／黄銅の腕輪 | DEX+8 | — | 標準 | bracelet系列×1・DEX；— |
| craft_resist_elem_res_thunder／雷除けの腕輪 | DEX+6 | ELEM_RES:thunder+10 | 個別耐性 | bracelet系列×0.75・DEX；— |
| craft_resist_elem_res_water／水守りの腕輪 | DEX+6 | ELEM_RES:water+10 | 個別耐性 | bracelet系列×0.75・DEX；— |
| craft_resist_status_res_charm／心守りの腕輪 | DEX+6 | STATUS_RES:charm+12 | 個別耐性 | bracelet系列×0.75・DEX；— |
| craft_resist_status_res_freeze／凍結除けの腕輪 | DEX+6 | STATUS_RES:freeze+15 | 個別耐性 | bracelet系列×0.75・DEX；— |
| craft_resist_status_res_taunt／平静の腕輪 | DEX+6 | STATUS_RES:taunt+12 | 個別耐性 | bracelet系列×0.75・DEX；— |
| craft_resist_status_res_toxic／猛毒除けの腕輪 | DEX+6 | STATUS_RES:toxic+14 | 個別耐性 | bracelet系列×0.75・DEX；— |

### 首飾り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cr2_necklace／沼の宝玉の首飾り | HP+23 | MP_SAVE+5 | 継戦 | necklace系列×0.8・HP；— |
| craft_resist_elem_res_earth／土守りの首飾り | HP+21 | ELEM_RES:earth+10 | 個別耐性 | necklace系列×0.75・HP；— |
| craft_resist_elem_res_ice／霜除けの首飾り | HP+21 | ELEM_RES:ice+10 | 個別耐性 | necklace系列×0.75・HP；— |
| craft_resist_status_res_bleed／止血の首飾り | HP+21 | STATUS_RES:bleed+15 | 個別耐性 | necklace系列×0.75・HP；— |
| craft_resist_status_res_fear／勇気の首飾り | HP+21 | STATUS_RES:fear+14 | 個別耐性 | necklace系列×0.75・HP；— |
| craft_resist_status_res_sleep／覚醒の首飾り | HP+21 | STATUS_RES:sleep+14 | 個別耐性 | necklace系列×0.75・HP；— |
| craft_resist_status_res_stun／気絶除けの首飾り | HP+21 | STATUS_RES:stun+14 | 個別耐性 | necklace系列×0.75・HP；— |
| necklace_t4／青石の首飾り | HP+28 | — | 標準 | necklace系列×1・HP；— |

### お守り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| charm_t4／沢石のお守り | MP+11 | — | 標準 | charm系列×1・MP；— |
| cr2_charm／魔除けのお守り | MP+10 | MAGIC_CUT+3 | 魔法軽減 | charm系列×0.85・MP；— |
| cr2_charm_summer／火袋のお守り | MP+8 | ELEM_RES:fire+15、ELEM_RES:ice-12 | 炎対策 | charm系列×0.75・MP；— |
| craft_resist_elem_res_fire／火袋のお守り・炎 | MP+8 | ELEM_RES:fire+12 | 個別耐性 | charm系列×0.75・MP；— |
| craft_resist_elem_res_none／無響の護符 | MP+8 | ELEM_RES:none+10 | 個別耐性 | charm系列×0.75・MP；無属性耐性は固定専用の既存経路を検証 |
| craft_resist_status_res_curse／魔除けのお守り・呪い | MP+8 | STATUS_RES:curse+14 | 個別耐性 | charm系列×0.75・MP；— |
| craft_resist_status_res_petrify／石化除けの護符 | MP+8 | STATUS_RES:petrify+12 | 個別耐性 | charm系列×0.75・MP；— |
| craft_resist_status_res_seal／解封の護符 | MP+8 | STATUS_RES:seal+14 | 個別耐性 | charm系列×0.75・MP；— |
| craft_resist_status_res_weaken／魔力留めの護符 | MP+8 | STATUS_RES:weaken+14 | 個別耐性 | charm系列×0.75・MP；— |
| u_map2_nox_lantern／冥燭の提灯（別枠） | MP+8 | ELEM_RES:dark+15、ELEM_RES:light-12 | 闇対策 | charm系列×0.75・MP；別枠公開・実入手確認 |

## ★3（16件）

### マント

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cloak_t6／森渡りのマント | RES+10、SPD+1 | — | 標準 | 防具式；— |
| cr3_cloak／ハーピー羽のマント | RES+8、SPD+1 | FIRST_SPD+16 | 初動 | 防具式；固定化キーを新抽選から除外 |

### 指輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cr3_ring_summer／夏至の指輪 | MAG+9 | ELEM_RES:light+15、ELEM_RES:dark-12 | 魔術・光対策 | ring系列×0.75・MAG；主能力振替：同系列の強化曲線を使用 |
| resist_s3_elem_res_slash／刃返しの指輪 | STR+9 | ELEM_RES:slash+14 | 個別耐性 | ring系列×0.75・STR；— |
| ring_t6／樫紋の指輪 | STR+13 | — | 標準 | ring系列×1・STR；— |
| resist_s3_status_res_blind／明灯の指輪（別枠） | STR+9 | STATUS_RES:blind+22 | 個別耐性 | ring系列×0.75・STR；別枠公開・実入手確認 |

### 腕輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| bracelet_t6／猟紋の腕輪 | DEX+13 | — | 標準 | bracelet系列×1・DEX；— |
| cr3_bracelet／暴風の腕輪 | DEX+11 | ELEM_DMG:wind+8、STATUS_ON_HIT:bleed+4 | 風・出血 | bracelet系列×0.8・DEX；新固定・通常攻撃時のみ・重複検証 |
| resist_s3_elem_res_pierce／貫き除けの腕輪 | DEX+9 | ELEM_RES:pierce+14 | 個別耐性 | bracelet系列×0.75・DEX；— |
| resist_s3_status_res_paralysis／脈守りの腕輪 | DEX+9 | STATUS_RES:paralysis+22 | 個別耐性 | bracelet系列×0.75・DEX；— |

### 首飾り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cr3_necklace／古代文字の首飾り | HP+37 | PARTY_BUFF_POWER+6 | 支援 | necklace系列×0.85・HP；— |
| necklace_t6／琥珀の首飾り | HP+43 | — | 標準 | necklace系列×1・HP；— |
| resist_s3_elem_res_blunt／衝撃返しの首飾り | HP+32 | ELEM_RES:blunt+14 | 個別耐性 | necklace系列×0.75・HP；— |
| resist_s3_status_res_bleed／血止め針の首飾り | HP+32 | STATUS_RES:bleed+24 | 個別耐性 | necklace系列×0.75・HP；— |

### お守り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| charm_t6／鹿角の護符 | MP+17 | — | 標準 | charm系列×1・MP；— |
| cr3_charm_boss／嵐の瞳のお守り | MP+14 | HEAL_RECEIVED+8 | 被回復 | charm系列×0.8・MP；— |

## ★4（17件）

### マント

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cloak_t8／白波のケープ | RES+14、SPD+2 | — | 標準 | 防具式；— |
| cr_sunlit_stole／暁祷のストール | RES+9、MAG+5、MP+5 | ELEM_RES:light+15、ELEM_RES:dark-12 | 光対策・魔術 | 防具式・術者型；— |

### 指輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| craft_ring_4_s4／千里眼の指輪 | DEX+16 | HIT+6 | 精密 | ring系列×0.8・DEX；主能力振替：同系列の強化曲線を使用 |
| resist_s4_elem_res_wind／風鎮めの指輪 | STR+14 | ELEM_RES:wind+16 | 個別耐性 | ring系列×0.75・STR；— |
| ring_t8／銀月の指輪 | STR+19 | — | 標準 | ring系列×1・STR；— |

### 腕輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| bracelet_t8／銀編みの腕輪 | DEX+19 | — | 標準 | bracelet系列×1・DEX；— |
| resist_s4_status_res_freeze／暖脈の腕輪 | DEX+14 | STATUS_RES:freeze+24 | 個別耐性 | bracelet系列×0.75・DEX；— |
| nd_sord_bracelet／ソルドの黒曜腕輪（別枠） | DEX+14 | ELEM_RES:fire+7 | 炎対策 | bracelet系列×0.75・DEX；別枠公開・実入手確認 |

### 首飾り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| craft_necklace_5_s4／守護の首飾り | HP+51 | HEAL_RECEIVED+9 | 被回復 | necklace系列×0.85・HP；— |
| necklace_t8／銀葉の首飾り | HP+60 | — | 標準 | necklace系列×1・HP；— |
| resist_s4_elem_res_ice／霜解けの首飾り | HP+45 | ELEM_RES:ice+16 | 個別耐性 | necklace系列×0.75・HP；— |
| resist_s4_status_res_poison／毒抜きの首飾り | HP+45 | STATUS_RES:poison+24 | 個別耐性 | necklace系列×0.75・HP；— |

### お守り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| charm_t8／白貝の護符 | MP+24 | — | 標準 | charm系列×1・MP；— |
| cr_map3_moon_earring／月潮の耳飾り | MP+21 | PARTY_BUFF_POWER+7 | 支援 | charm系列×0.85・MP；— |
| craft_charm_6_s4／知恵の護符 | MP+21 | MP_SAVE+6 | 継戦 | charm系列×0.85・MP；固定化キーを新抽選から除外 |
| resist_s4_elem_res_fire／炎返しの護符 | MP+18 | ELEM_RES:fire+16 | 個別耐性 | charm系列×0.75・MP；— |
| resist_s4_status_res_silence／響きの護符 | MP+18 | STATUS_RES:silence+22 | 個別耐性 | charm系列×0.75・MP；— |

## ★5（13件）

### マント

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cloak_t10／夕霧の肩掛け | RES+17、SPD+2 | — | 標準 | 防具式；— |
| cr5_thorn_ward_cloak／呪封じの外套 | RES+15、SPD+2 | ELEM_RES:dark+15、ELEM_RES:light-12 | 闇対策 | 防具式；— |
| u_morla_veil／深淵の薄衣（別枠） | RES+15、SPD+2 | ELEM_RES:water+15、ELEM_RES:thunder-12 | 水対策 | 防具式；別枠公開・実入手確認 |

### 指輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| ring_t10／黒曜の指輪 | STR+26 | — | 標準 | ring系列×1・STR；— |
| ring_t9／鎮身の指輪 | MAG+21 | HEAL_RECEIVED+8 | 魔術・被回復 | ring系列×0.8・MAG；主能力振替：同系列の強化曲線を使用；再配置世代限定 |

### 腕輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| bracelet_t10／黒曜の腕輪 | DEX+26 | — | 標準 | bracelet系列×1・DEX；— |
| resist_s5_elem_res_water／潮払いの腕輪 | DEX+19 | ELEM_RES:water+18 | 個別耐性 | bracelet系列×0.75・DEX；— |

### 首飾り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| necklace_t10／黒真珠の首飾り | HP+80 | — | 標準 | necklace系列×1・HP；— |
| resist_s5_elem_res_earth／岩守の首飾り | HP+60 | ELEM_RES:earth+18 | 個別耐性 | necklace系列×0.75・HP；— |
| resist_s5_status_res_stun／気付け石の首飾り（別枠） | HP+60 | STATUS_RES:stun+28 | 個別耐性 | necklace系列×0.75・HP；別枠公開・実入手確認 |

### お守り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| charm_t10／黒曜の護石 | MP+32 | — | 標準 | charm系列×1・MP；— |
| resist_s5_elem_res_dark／夜明けの護符 | MP+24 | ELEM_RES:dark+18 | 個別耐性 | charm系列×0.75・MP；— |
| resist_s5_status_res_seal／解印の護符 | MP+24 | STATUS_RES:seal+27 | 個別耐性 | charm系列×0.75・MP；— |

## ★6（19件）

### マント

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cloak_t12／蒼羽の外套 | RES+20、SPD+2 | — | 標準 | 防具式；— |
| craft_cloak_4_s6／影渡りの外套 | RES+17、SPD+2 | EVA+5 | 回避 | 防具式；固定化キーを新抽選から除外 |
| craft_cloak_5_s6／深雪のマント | RES+17、SPD+2 | MAGIC_CUT+4 | 魔法軽減 | 防具式；固定化キーを新抽選から除外 |
| craft_cloak_6_s6／護岩のケープ | RES+17、SPD+2 | PHYS_CUT+4 | 物理軽減 | 防具式；固定化キーを新抽選から除外 |
| nd_ohrun_cloak／オールンの竜鱗マント（別枠） | RES+16、SPD+2 | ELEM_RES:fire+12 | 炎対策 | 防具式；別枠公開・実入手確認 |

### 指輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| craft_ring_7_s6／血盟の指輪 | STR+29 | LIFESTEAL+3 | 吸収 | ring系列×0.85・STR；固定化キーを新抽選から除外 |
| resist_s6_status_res_confusion／理性の指輪 | STR+25 | STATUS_RES:confusion+30 | 個別耐性 | ring系列×0.75・STR；— |
| ring_t12／蒼玉の指輪 | STR+34 | — | 標準 | ring系列×1・STR；— |

### 腕輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| bracelet_t12／蒼鋼の腕輪 | DEX+34 | — | 標準 | bracelet系列×1・DEX；— |
| resist_s6_elem_res_thunder／雷よけの銀環 | DEX+25 | ELEM_RES:thunder+20 | 個別耐性 | bracelet系列×0.75・DEX；— |

### 首飾り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| craft_necklace_8_s6／賢者の首飾り | HP+89 | MP_SAVE+6 | 継戦 | necklace系列×0.85・HP；固定化キーを新抽選から除外 |
| necklace_t12／蒼晶の首飾り | HP+104 | — | 標準 | necklace系列×1・HP；— |
| resist_s6_status_res_sleep／目覚めの首飾り | HP+78 | STATUS_RES:sleep+30 | 個別耐性 | necklace系列×0.75・HP；— |

### お守り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| charm_t12／蒼繭のお守り | MP+41 | — | 標準 | charm系列×1・MP；— |
| cr_map5_mechanism_talisman／機封じの護符 | MP+33 | TYPE_BONUS:machine+10 | 機械対策 | charm系列×0.8・MP；— |
| craft_charm_9_s6／疾風の護符 | MP+35 | FIRST_SPD+17 | 初動 | charm系列×0.85・MP；— |
| resist_s6_elem_res_none／静域の護符 | MP+30 | ELEM_RES:none+20 | 個別耐性 | charm系列×0.75・MP；無属性耐性は固定専用の既存経路を検証 |
| resist_s6_status_res_curse／呪逐の護符（別枠） | MP+30 | STATUS_RES:curse+32 | 個別耐性 | charm系列×0.75・MP；別枠公開・実入手確認 |
| u_map5_arkon_drop／昇降機の制御環（別枠） | MP+30 | ELEM_RES:thunder+15、ELEM_RES:water-12 | 雷対策 | charm系列×0.75・MP；別枠公開・実入手確認 |

## ★7（13件）

### マント

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| cloak_t13／明け風のマント | RES+20、SPD+2 | EVA+5 | 回避 | 防具式；再配置世代限定 |
| cloak_t14／夜明けのマント | RES+23、SPD+3 | — | 標準 | 防具式；— |
| cr_map5_nullcloak／封魔の外套 | RES+21、SPD+2 | ELEM_RES:dark+15、ELEM_RES:light-12 | 闇対策 | 防具式；— |
| u_orthez_shroud／封骸の経帷子（別枠） | RES+19、SPD+2 | ELEM_RES:dark+15、ELEM_RES:light-12 | 闇対策 | 防具式；別枠公開・実入手確認 |

### 指輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| resist_s7_elem_res_light／光還しの指輪 | STR+32 | ELEM_RES:light+22 | 個別耐性 | ring系列×0.75・STR；— |
| resist_s7_status_res_doom／命数の指輪 | STR+32 | STATUS_RES:doom+35 | 個別耐性 | ring系列×0.75・STR；— |
| ring_t14／星鉄の印環 | STR+43 | — | 標準 | ring系列×1・STR；— |

### 腕輪

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| bracelet_t13／正鵠の腕輪 | DEX+37 | HIT+7 | 精密 | bracelet系列×0.85・DEX；再配置世代限定 |
| bracelet_t14／星鉄の腕輪 | DEX+43 | — | 標準 | bracelet系列×1・DEX；— |

### 首飾り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| necklace_t13／魔泉の首飾り | HP+111 | MP_SAVE+7 | 継戦 | necklace系列×0.85・HP；再配置世代限定 |
| necklace_t14／星砂の首飾り | HP+130 | — | 標準 | necklace系列×1・HP；— |

### お守り

| ID／装備名 | 基本性能案 | 固定効果案 | 専門性 | 強化・確認 |
|---|---|---|---|---|
| charm_t13／戦陣のお守り | MP+45 | PARTY_BUFF_POWER+8 | 支援 | charm系列×0.85・MP；再配置世代限定 |
| charm_t14／星砂の護符 | MP+52 | — | 標準 | charm系列×1・MP；— |

## 追加・再配置の候補（140件外）

標準STR/DEX/HP/MPと耐性品だけでは魔法攻撃・回復・物理速度・状態異常の選択が不足。★1〜7の各★で攻撃型（STRまたはMAG）・回復支援・速度・耐性の入手機会を確認し、未使用IDの再配置を優先。候補：魔力の指輪（MAG・魔法ダメージ）、疾風の腕輪（DEX・SPD）、治癒の首飾り（HP・HEAL_POWER）、毒針の腕輪（DEX・毒3〜5%）、火種の指輪（MAG・火傷3〜5%）、静寂の護符（MP・沈黙耐性）、速攻のマント（SPD・FIRST_SPD）。新規追加数は未確定。

## 実装前の検証

- アクセサリーの現行強化は種類で主能力を固定しているため、個別主能力振替を基礎値・強化・レアリティ補間・UI・戦闘で共通化する。旧個体の主能力を変更しない。

- 最大HP/MP、SPD、耐性・状態異常、同一品2個、二刀流＋付与品2個、マントとの重複、最大強化での上位★乗り換えを確認。現行上限を維持し、必要時のみ変更案を別検証。

- [装備台帳](https://github.com/MTE317/english-quest/blob/main/game/verification/equipment-weight/equipment.csv)／[装備マスター](https://github.com/MTE317/english-quest/blob/main/data/armor_equipment_v1.json)／[強化仕様](https://github.com/MTE317/english-quest/blob/main/game/js/equipment-scaling.js)／[銘柄設計](https://github.com/MTE317/english-quest/blob/main/game/js/drop-lineup-v2-data.js)

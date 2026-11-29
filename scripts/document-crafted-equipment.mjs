import fs from 'node:fs';
import {buildGameData,GAME_FILES} from '../game/js/gamedata.js';
import {parseCsv,parseAmounts} from '../game/js/csv.js';
import {describeEffect} from '../game/js/equipment-effects.js';
const root=new URL('../',import.meta.url);
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>{const text=fs.readFileSync(new URL('data/'+file,root),'utf8').replace(/^\uFEFF/,'');return [key,file.endsWith('.json')?JSON.parse(text):parseCsv(text).rows];}));
const data=buildGameData(raw),early=data.recipes.filter(r=>Number(r.workshop_rank)<=3);
const result=JSON.parse(fs.readFileSync(new URL('docs/verification/crafted-equipment.json',root),'utf8'));
let md=`# 制作装備の再設計（2026-11-29）

添付された recipes_star1-3_draft.csv の90件を採用し、★1〜3の旧58件を置換。★4以上の113件を含め専用製作は203件。仕様正本は[装備・制作・エンチャント](specs/equipment-crafting.md)、実装値は[data/recipes.csv](../data/recipes.csv)。通常装備の汎用製作も維持する。

## 決定したルール

- 製作品の基礎値は×1.10。武器威力・魔法補助・鎌術補助・防具・マントに一度だけ適用。通常レアリティ倍率は重ねない。装飾品には独立した基礎値がないため、付与効果の数値を一律10%増やすことはしない。
- 固有候補4つから2〜4個＋共通0〜2個、固有値80〜120%の抽選と工房倍率は維持する。季節装備はCSVの強い候補値を採用し、追加の隠れ倍率は設けない。
- 全段階で単独製作。前段階・素体・付与効果の継承は不要。手持ち装備を勝手に消費しない。
- 通常素材と季節モンスターの通常ドロップはエッセンス経由。直接指定はレア・季節限定レア・ボス通常のみ。ボス通常は変換の対象外。
- ★1は通年の通常敵だけで製作できる。基本はレア1個＋エッセンス1個、案にあるレア2個・レア2種の組合せも採用。★2〜3は各種類に計1〜3件。季節限定レアは1個で製作可能。
- 属性追加装備と扇の標準風属性は同属性のエッセンスを必須とする。属性耐性だけを候補に持つ防具は属性追加装備とは区別する。
- 旧★1〜3の製作IDは保持・移行しない（ユーザー了承済み）。所持素材のIDと個数、通常・ボスの既存装備は維持する。
- 上位段階のエッセンスの供給調整は新ダンジョンの設計時に行う。

## 添付案との差分

1. 炎鱗の剣・春風の短剣の季節限定レア2個を1個に変更。炎鱗の剣の説明も1個に合わせる。
2. 大地の大剣に土、嵐の大槍に風、透き羽の扇に風のエッセンス1個を追加。ボス素材の要求は維持。
3. 封印の鎚の廃止済み \`VS_DEBUFFED\` を「スタン状態への特効25%」に具体化。
4. ★4以上も派生条件を空にし、直接指定の通常素材をエッセンスへ移す。水鏡の剣は同じ敵のレア素材1個を鍵として残す。属性指定は同属性エッセンスへ統一する。

添付原案は[recipes-star1-3-draft.csv](recipes-star1-3-draft.csv)に保存。生成は \`node scripts/rebuild-crafted-recipes.mjs\`。新しい素材や敵の変更を取り込む際も実行後にテストを行う。

## 基本値の試算

×1.05・1.08・1.10・1.12を比較し、レジェンダリー相当の基礎値でアーティファクト（×1.13）・オリジン（×1.16）が上回る余地を残す×1.10を採用。同じ★・強化値で、付与効果を除いた戦士の正解通常攻撃を100乱数種で比較した。キャラクター自身のSTRもダメージへ寄与するので、基礎値10%増は総ダメージ10%増にはならない。

| ★ / Lv | コモン平均ダメージ | 製作×1.10 | 増加率 |
| --- | ---: | ---: | ---: |
`;
for(const r of result.combat){const c=r.candidates.find(c=>c.multiplier===1.1);md+=`| ${r.star} / ${r.level} | ${r.commonDamage} | ${c.damage} | ${c.increasePercent}% |\n`;}
md+=`
試算コード：\`node scripts/measure-crafted-equipment.mjs\`。詳細結果：[crafted-equipment.json](verification/crafted-equipment.json)。この比較は基礎倍率の差を分離するもので、全職・全敵・当たり効果込みの勝率を保証するものではない。

## エッセンスの配分

下の供給割合は4季節・13地点を等頻度で訪問し通常枠から1体を選ぶ参考値。実際の訪問経路・敵数・季節優先枠によって変わる。需要は90レシピを各1回製作した際の個数で、レシピの人気は加味しない。獣竜・人魔・生命を主用途にし、機巧・精霊・霊魂を少なめにした。

| エッセンス | 参考供給割合 | レシピ需要 |
| --- | ---: | ---: |
`;
for(const r of result.essenceDistribution)md+=`| ${r.name} | ${r.referenceSupplyPercent}% | ${r.recipeDemand} |\n`;
md+=`
## ★1〜3の全90レシピ

数値は固有候補の基準値（実際は抽選・工房倍率を適用）。ゴールドはゲーム表示額。価格と必要数は以下を正とする。

| ★ | 装備 | 種類 | 材料 | G | 固有候補4つ |
| --- | --- | --- | --- | ---: | --- |
`;
for(const r of early){const d=data.equipment.get(r.id);const kind=r.weapon_type?data.weaponTypes.get(r.weapon_type).name:(r.armor_weight?({heavy:'重',medium:'中',light:'軽'}[r.armor_weight])+({head:'頭',body:'胴',arm:'腕'}[r.slot]):({cloak:'マント',accessory:'装飾品'}[r.slot]));md+=`| ${d.star} | ${d.name} | ${kind} | ${parseAmounts(r.materials).map(m=>data.materials.get(m.id).name+'×'+m.count).join('・')} | ${r.gold} | ${Object.entries(d.fixedEffects).map(([k,v])=>describeEffect(data,k,v)).join('／')} |\n`;}
md+=`
## 検証

全203件を前段階なしで製作できること、所持装備を消費・継承しないこと、90件の候補数とカテゴリ数、序盤の素材入手可能性、属性の対応、通常素材を変換しても鍵素材が減らないこと、倍率の重複防止、再付与・保存再開を自動テストする。必要素材数と価格の最終的な手応えはテストプレイで調整する。
`;
fs.writeFileSync(new URL('docs/crafted-equipment-redesign.md',root),md);

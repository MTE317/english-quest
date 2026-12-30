import { stoneV3Active, luckStone, STONE_V3 } from './adventure-stones-v3.js';
import { affixV4Active } from './affix-design-v4.js';
import { starLuckCrystalId } from './adventure-effects-v4.js?v=enemy-redesign-runtime-1';
import { QUALITY_CRYSTALS, TRANSFER_CRYSTAL_ID, PROMOTION_CRYSTAL_ID } from './rarity-items.js?v=affix-transfer-1';

const materials = [...Object.keys(QUALITY_CRYSTALS), TRANSFER_CRYSTAL_ID, PROMOTION_CRYSTAL_ID];
const counts = [3,2,1,1,1,1];
const rewards = [
  // 紫紺・黄金・深紅・虹彩・継承・創世（%）、エピック以上4等級（%）、追加AP
  [[60,20,3,0.8,16,0.2],[75,20,4,1],50],
  [[55.5,22,4,1.2,17,0.3],[72,22,5,1],75],
  [[51,24,5,1.6,18,0.4],[69,24,6,1],100],
  [[46.5,26,6,2,19,0.5],[65,26,7.5,1.5],125],
  [[41,28,8,2.3,20,0.7],[61,28,9,2],150],
  [[35,30,10,3.1,21,0.9],[57,30,11,2],175],
  [[30,31,12,3.9,22,1.1],[53,32,12.5,2.5],200],
  [[25,32,14,4.7,23,1.3],[49,34,14,3],220],
  [[21,32,16,5.5,24,1.5],[45,36,15.5,3.5],240],
  [[17,31,18,7.3,25,1.7],[40,38,18,4],260],
  [[13,30,20,9,26,2],[35,40,20.5,4.5],280],
  [[10,28,22,10.5,27,2.5],[30,42,23,5],300],
];

export function rareRewards(star) {
  const [crystal,gear,ap]=rewards[star-1];
  return {crystal, weights:[0,0,0,...gear], ap};
}

export function addRareCrystals(star,mats,rng) {
  const {crystal}=rareRewards(star);
  for (let i=0;i<2;i++) {
    let roll=rng()*100;
    let j=0;
    while (j<crystal.length-1 && roll>=crystal[j]) roll-=crystal[j++];
    const id=materials[j];
    mats[id]=(mats[id]??0)+counts[j];
  }
}

export function crystalRows(data,star) {
  if(stoneV3Active(data))return [0,1,2].map(g=>({name:data.materials.get(luckStone(g)).name,detail:'2回抽選',chance:STONE_V3.grade[star<=2?0:star<=4?1:star<=8?2:3][5][g]/100}));
  if(affixV4Active(data))return [{name:data.materials.get(starLuckCrystalId(star)).name,detail:'×2',chance:1}];
  return rareRewards(star).crystal.map((weight,i)=>({
    name:data.materials.get(materials[i]).name, detail:'×'+counts[i], chance:weight/100,
  }));
}

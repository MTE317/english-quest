import { rollCraftEnemyMaterials } from './crafting-loot-v1.js';
import { PUBLIC_JEWEL_FEES, PUBLIC_BOUNTY_FEES } from './public-gold-economy.js';
import { advancePreviousMagicBattleImprint,advancePreviousMagicUnique,advancePreviousMagicClearImprint } from './magic-stone-reward-rng-compat.js';
import { rollCatalysts, FIXED_CATALYST_MATERIALS } from './fixed-equipment-economy.js?v=loot-search-1';
import { magicCoreId, rollMagicUniqueMaterials, magicSiteImprints, pickMagicSiteImprint, rollMagicClearCores } from './magic-stone-economy.js?v=magic-stone-economy-2';
import { MATERIAL_A_SITES as sites, MATERIAL_A_JEWELS as jewels, MATERIAL_A_CONFIG as C } from './material-economy-a-data.js';
import { equipStone, imprintStone, luckStone, STONE_V3, pickStone } from './adventure-stones-v3.js';
export { C as MATERIAL_A_CONFIG };
export const materialAActive = data => data?.materialCleanupVersion===2;
export const materialASite = id => sites[id]??null;
export const jewelId = family => 'adventure_jewel_'+family.replace(':','_');
export const JEWEL_MATERIALS=Object.entries(jewels).map(([family,name])=>({id:jewelId(family),name,kind:'rarity_crystal',stoneType:'jewel',rank:1,description:'冒険追加効果に使用（全★共通・売却不可）'}));
export const jewelFamily = (key,target) => key==='offense'?'off:'+target:key==='element_guard'?'ward:'+target:key==='status_guard'?'status:'+target:key==='bounty'?'bounty':null;
export function jewelPayment(star,key,target,{fixedEquipment=false}={}){
  const family=jewelFamily(key,target);
  if(!Object.hasOwn(jewels,family))throw Error('宝珠の指定が不正です。');
  return {id:jewelId(family),count:key==='bounty'?C.bountyJewelCost:C.jewelCosts[star-1],gold:(fixedEquipment?(key==='bounty'?PUBLIC_BOUNTY_FEES:PUBLIC_JEWEL_FEES):(key==='bounty'?C.bountyJewelFeeByStar:C.jewelFeeByStar))[star-1]};
}
export function jewelMultiplier(data,game,star){
  const highest=Math.max(0,...data.worldRoutes.nodes.filter(n=>!n.pending&&data.worldDiscovery?.kindByKey[n.key]==='main'&&(game.cleared?.[n.id]??0)>0).map(n=>n.rank));
  return highest-star>=5?.25:highest-star>=3?.65:1;
}
const add=(out,id,n=1)=>{out[id]=(out[id]??0)+n;};
const grade=(weights,rng)=>pickStone(weights.map((w,i)=>[i,w]),rng);
const imprintGrade=(star,role,rng)=>grade(C.imprintGrade[star<=4?0:star<=8?1:2][role],rng);
const luckGrade=(star,role,rng)=>grade(C.oldLuckGrade[star<=2?0:star<=4?1:star<=8?2:3][role],rng);
// Each same-star imprint is equally likely, regardless of how many sites carry it.
export function rareMaterialImprints(star){
  const ids=[...new Set(Object.entries(sites).filter(([,p])=>p.star===star).flatMap(([id])=>magicSiteImprints(id)))];
  if(!ids.length)throw Error('希少種の刻印石候補がありません。');
  return ids;
}
export function rollRareMagicMaterials(star,rng){
  const out={},imprints=rareMaterialImprints(star);
  for(let i=0;i<3;i++){
    const draw=rng();
    if(draw<.4)add(out,imprints[Math.floor(rng()*imprints.length)]);
    else if(draw<.8)add(out,FIXED_CATALYST_MATERIALS[Math.floor(rng()*FIXED_CATALYST_MATERIALS.length)].id);
  }
  return out;
}
export function rollBattleMaterialA(site,star,enemies,rng,{rare=null,rareType=null,multiplier=1,fixedEquipment=false,magicRng=rng,perEnemy=false,lootSearch=false,craftRng=null}={}){
  if(craftRng&&(!fixedEquipment||!perEnemy||typeof craftRng!=='function'||craftRng===rng||craftRng===magicRng||magicRng===rng))
    throw Error('制作素材には独立乱数と個体別抽選が必要です。');
  const p=sites[site], out={};if(!p)return out;
  const role=Math.max(-1,...enemies.map(e=>C.roleOrder.indexOf(e.role)));
  if(role>=0){
    if(!fixedEquipment&&rng()<C.perBattle.equipment[role])add(out,equipStone(pickStone(p.equip,rng)));
    // Compatibility is only for independent expedition streams. Direct sampling
    // helpers may omit magicRng and intentionally use one RNG for rate tests.
    if(fixedEquipment&&magicRng!==rng)advancePreviousMagicBattleImprint(rng,role,multiplier);
    const imprintRng=fixedEquipment?magicRng:rng;
    if(imprintRng()<C.perBattle.imprint[role]*(fixedEquipment?multiplier:1))for(let i=0;i<C.perBattle.imprintQuantity[role];i++){
      if(fixedEquipment)add(out,pickMagicSiteImprint(site,imprintRng));
      else{
        const family=pickStone(p.imprint,rng);
        if(family!=='race:'+rareType)add(out,imprintStone(family,imprintGrade(star,role,rng)));
      }
    }
    if(rng()<C.perBattle.jewel[role]*multiplier&&!(role===4&&p.jewel==='bounty'))add(out,jewelId(p.jewel));
    if(!fixedEquipment&&rng()<C.oldLuckRates[role])for(let i=0;i<(role===4?2:1);i++)add(out,luckStone(luckGrade(star,role,rng)));
  }
  if(!fixedEquipment&&rare?.reward==='crystal')for(let i=0;i<2;i++)add(out,luckStone(luckGrade(star,5,rng)));
  if(fixedEquipment){
    // Keep the expedition RNG position stable for catalysts and subsequent encounters.
    if(role>=0){rng();rng();}
    if(magicRng!==rng)advancePreviousMagicUnique(rng,star,enemies);
    for(const [id,count] of Object.entries(craftRng ? rollCraftEnemyMaterials(star,enemies,craftRng,magicRng,{lootSearch}) : rollMagicUniqueMaterials(star,enemies,magicRng,{perEnemy,lootSearch})))add(out,id,count);
    if(rare?.reward==='crystal'){
      if(perEnemy)for(const [id,count] of Object.entries(rollRareMagicMaterials(star,magicRng)))add(out,id,count);
      else for(let i=0;i<3;i++)add(out,pickMagicSiteImprint(site,magicRng));
    }
    // Ordinary catalysts remain independent of the dedicated magic-reward RNG.
    for(const [id,count] of Object.entries(rollCatalysts(enemies,rng,{perEnemy})))add(out,id,count);
  }
  return out;
}
export function validFirstMaterialChoice(site,choice,{fixedEquipment=false}={}){
  const p=sites[site];return !!p&&(fixedEquipment?choice==null:p.equip.some(([id])=>id===choice?.kind)&&p.imprint.some(([id])=>id===choice?.family));
}
export function rollClearMaterialA(site,star,first,rng,choice,multiplier=1,{fixedEquipment=false,magicRng=rng}={}){
  const p=sites[site],out={};if(!p)return out;
  if(!fixedEquipment&&rng()<C.clear.equipment)add(out,equipStone(pickStone(p.equip,rng)));
  if(fixedEquipment&&magicRng!==rng)advancePreviousMagicClearImprint(rng,multiplier);
  if(!fixedEquipment&&rng()<C.clear.imprint){const family=pickStone(p.imprint,rng);add(out,imprintStone(family,imprintGrade(star,1,rng)));}
  const clearRate=p.jewel==='bounty'?C.clear.bountyJewel:C.clear.jewel;
  if(rng()<clearRate*multiplier)add(out,jewelId(p.jewel));
  if(first){
    if(!fixedEquipment){
      if(choice&&!validFirstMaterialChoice(site,choice))throw Error('この地点の初踏破素材を選択してください。');
      add(out,equipStone(choice?.kind??p.equip[0][0]));
      add(out,imprintStone(choice?.family??p.imprint[0][0],0));
    }
    if(site===C.clear.tutorialOnly.siteId)add(out,jewelId(C.clear.tutorialOnly.jewel),C.clear.tutorialOnly.count);
  }
  if(fixedEquipment){
    for(let i=0;i<(first?2:1);i++)add(out,pickMagicSiteImprint(site,magicRng));
    const cores=rollMagicClearCores(star,first,magicRng);
    if(cores)add(out,magicCoreId(star),cores);
    rng(); // Retain the former clear draw position.
  }
  return out;
}
// Ties follow the authored site order. Include this grant in each subsequent pick.
function leastOwnedImprints(ids,stock,count){
  const materials={};
  if(!ids.length)throw Error('対象の刻印石がありません。');
  const owned=id=>(stock[id]??0)+(materials[id]??0);
  for(let i=0;i<count;i++)add(materials,ids.reduce((a,b)=>owned(b)<owned(a)?b:a));
  return materials;
}

export const GUILD_MILESTONES=Object.freeze({
  5:{ms_core_mid:15},10:{ms_core_high:15},15:{ms_core_high:25},20:{ms_core_high:50}
});

function fixedGuildMaterials(key,stock,nodes){
  const [scope,id,stage]=key.split(':');
  if(scope==='world'&&stage==='complete'){
    const milestone=GUILD_MILESTONES[/^map1-(5|10|15|20)$/.exec(id)?.[1]];
    return milestone?{...milestone}:null;
  }
  if(scope==='site'&&sites[id]){
    const count={observe:1,boss:1,complete:2}[stage];
    if(!count||!STONE_V3.guild[key])return null;
    return leastOwnedImprints(magicSiteImprints(id),stock,count);
  }
  if(scope!=='map'||!STONE_V3.guild[key])return null;
  const covered=nodes.filter(n=>!n.pending&&Number(n.region??1)===Number(id));
  if(!covered.length)return null;
  if(stage==='complete'){
    const star=Math.round(covered.reduce((sum,n)=>sum+n.rank,0)/covered.length);
    return {[magicCoreId(star)]:star<=4?2:star<=8?6:10};
  }
  const ids=[...new Set(covered.flatMap(n=>magicSiteImprints(n.id)))];
  return leastOwnedImprints(ids,stock,stage==='observe'?2:3);
}

export function guildMaterialA(key,stock={},choice,{fixedEquipment=false,nodes=[]}={}){
  if(fixedEquipment){
    if(choice!==undefined)throw Error('この調査報酬では選べない素材です。');
    const materials=fixedGuildMaterials(key,stock,nodes);
    return materials?{materials,choices:[]}:null;
  }
  const p=STONE_V3.guild[({'world:map1-5:complete':'world:first5','world:map1-20:complete':'world:all20'})[key]??key];
  if(!p)return null;
  const [scope,id]=key.split(':'),site=scope==='site'?sites[id]:null;
  const [e,im,l]=p, out={};
  const choices=site&&e<0?[...site.equip.map(([k])=>equipStone(k)),...site.imprint.map(([f])=>imprintStone(f,0))]:[];
  const least=ids=>ids.reduce((best,k)=>(stock[k]??0)+(out[k]??0)<(stock[best]??0)+(out[best]??0)?k:best,ids[0]);
  if(choice!==undefined&&!choices.includes(choice))throw Error('この調査報酬では選べない素材です。');
  if(site){
    if(e<0)add(out,choice??least(choices));
    else{
      for(let i=0;i<e;i++)add(out,least(site.equip.map(([k])=>equipStone(k))));
      for(const g of im)add(out,least(site.imprint.map(([f])=>imprintStone(f,Math.min(g,site.star<=4?0:site.star<=8?1:2)))));
    }
  }
  for(const g of l)add(out,luckStone(g));
  return {materials:out,choices};
}

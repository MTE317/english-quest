// 実ランタイムの戦利品プールと装備性能で、公開対象・未取得品・不足を棚卸しする。
import { pathToFileURL } from 'node:url';
import { buildGameData } from '../../js/gamedata.js';
import { loadRaw } from '../monster-materials-v2/supply.mjs';
import { readJson } from '../../tests/helpers.js';
import { definitionForInstance, armorAcquisitionDefinition, individualDefinition } from '../../js/individual-equipment.js';
import { dropRefreshPool, dropRefreshRole, dropRefreshNamed, rollDropRefreshGearSet } from '../../js/drop-refresh.js';
import { craftAccess } from '../../js/craft-access.js';
import { equipmentPerformance } from '../../js/character.js';
import { equipmentIconKey } from '../../js/ui/equipment-icons.js';
import { weaponHandsForGeneration } from '../../js/equipment-rulebook.js';

const limits={weapon:[3,4,5],armor:[2,2,3],shield:[2,2,3],cloak:[3,3,5],accessory:[4,4,6]};
const roleSet=new Set(['midboss','boss','bounty']);
const category=def=>['head','body','arm'].includes(def.slot)?'armor':def.slot;
const kind=def=>category(def)==='armor'?`${def.armorWeight}:${def.slot}`:def.kind??def.slot;
const roleOf=(data,id)=>{
  const monster=data.monsters.get(id);
  return dropRefreshRole(data,{monsterId:id,boss:monster.isBoss,bounty:monster.role==='bounty'});
};

export function buildLineupAuditData() {
  const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),
    recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
  raw.balance.loot_refresh.active=true;
  return buildGameData(raw);
}
export function namedPlacements(data) {
  return data.worldRoutes.nodes.flatMap(node=>node.habitat.filter(({id})=>roleSet.has(roleOf(data,id)))
    .map(({id})=>({node,id,role:roleOf(data,id),candidates:dropRefreshNamed(data,id,node.rank)})));
}
function profile(data,def) {
  const recipe=craftAccess(data,def)?.recipe;
  const fixedIdentity={...data.dropRefreshFixedIdentity?.get(def.id),...recipe?.fixedEffects};
  const gear={id:def.id,rarity:'common',enh:0,effectSchema:2,dropRefresh:true,dropRarityGeneration:1,
    dropRarityFill:0, ...(def.armorStatus?{armorRulesGeneration:1}:{}),
    ...(Object.keys(fixedIdentity).length?{craftFixedEffects:fixedIdentity}:{}),
    ...(recipe?.weaponBase!=null?{craftWeaponBase:recipe.weaponBase}:{}),
    ...(def.dropBaseMultiplier!=null?{dropBaseMultiplier:def.dropBaseMultiplier}:{})};
  const resolved=definitionForInstance(data,gear);
  const member={equipmentRulesGeneration:1};
  const {base,fixed}=equipmentPerformance(data,member,gear,undefined,{includeAptitude:false});
  return {id:def.id,name:def.name,hands:weaponHandsForGeneration(data,resolved,1),base,fixed,
    element:resolved.addedElement??null,icon:equipmentIconKey(def,data)};
}
const sortedEffects=x=>JSON.stringify(Object.entries(x).sort(([a],[b])=>a.localeCompare(b,'en')));
function dominance(items) {
  // 固定効果・属性・持ち方が同じ品だけを比較（状況依存の効果を点数換算しない）。
  return items.flatMap(a=>items.flatMap(b=>{
    if(a.id===b.id||a.hands!==b.hands||a.element!==b.element||sortedEffects(a.fixed)!==sortedEffects(b.fixed))return [];
    const keys=new Set([...Object.keys(a.base),...Object.keys(b.base)]);
    const delta=[...keys].map(key=>(a.base[key]??0)-(b.base[key]??0));
    return delta.every(x=>x>=0)&&delta.some(x=>x>0)?[{better:a.id,weaker:b.id}]:[];
  }));
}
export function auditLineup(data=buildLineupAuditData()) {
  const placements=namedPlacements(data);
  const namedByStar=new Map();
  const named=placements.map(({node,id,role,candidates})=>{
    const sum=candidates.reduce((a,x)=>a+x.weight,0);
    let lower=0;
    return {site:node.id,star:node.rank,role,monster:id,candidates:candidates.map(({def,weight})=>{
      const draws=[0,(lower+weight/2)/sum,.999999];
      lower+=weight;
      const items=rollDropRefreshGearSet(data,{}, {monsterId:id,boss:role==='boss',bounty:role==='bounty'},node.rank,
        ()=>draws.shift()??.37,undefined,true);
      if(!namedByStar.has(node.rank))namedByStar.set(node.rank,new Map());
      namedByStar.get(node.rank).set(def.id,def);
      const first=items[0];
      if(!first)return {id:def.id,invalid:'not rolled'};
      const fixed=definitionForInstance(data,first).intrinsicEffects??{};
      return {id:def.id,actualId:first.id,rarity:first.rarity,slots:Object.keys(first.affixes).length,
        fixed,duplicates:Object.keys(first.affixes).filter(key=>Object.hasOwn(fixed,key))};
    })};
  });
  const stars=Array.from({length:7},(_,n)=>{
    const star=n+1;
    const pool=dropRefreshPool(data,star);
    const ids=new Set(pool.flatMap(row=>row.defs.map(def=>def.id)));
    const namedDefs=namedByStar.get(star)??new Map();
    const unavailable=[...data.equipment.values()].filter(def=>def.star===star&&!ids.has(def.id)&&!namedDefs.has(def.id))
      .map(base=>armorAcquisitionDefinition(data,base.id)??individualDefinition(data,base.id))
      .map(def=>({id:def.id,name:def.name,category:category(def),kind:kind(def),status:
        def.armorStatus??def.individualStatus??(def.affixV2Unavailable?'no_affixes':'no_acquisition'),unique:!!def.unique}));
    const rows=pool.map(({category,kind,defs})=>{
      const [min,target,max]=limits[category];
      const items=defs.map(def=>profile(data,def));
      return {category,kind,min,target,max,normal:defs.length,named:[...namedDefs.values()].filter(def=>
        (def.armorWeight?`${def.armorWeight}:${def.slot}`:def.kind??def.slot)===kind).length,
        minShort:Math.max(0,min-defs.length),targetShort:Math.max(0,target-defs.length),
        over:Math.max(0,defs.length-max),items,dominance:dominance(items),
        unavailable:unavailable.filter(row=>row.kind===kind&&row.category===category)};
    });
    return {star,normal:ids.size,named:namedDefs.size,unavailable:unavailable.length,
      ungrouped:unavailable.filter(item=>!rows.some(row=>row.kind===item.kind&&row.category===item.category)),
      minimumGroups:rows.filter(row=>!row.minShort).length,minimumShort:rows.reduce((n,row)=>n+row.minShort,0),
      targetShort:rows.reduce((n,row)=>n+row.targetShort,0), rows};
  });
  return {stars,named};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const report=auditLineup();
  if(process.argv.includes('--summary')){
    console.log(JSON.stringify({stars:report.stars.map(({rows,ungrouped,...star})=>({...star,
      short:rows.filter(row=>row.targetShort).map(({kind,normal,minShort,targetShort})=>({kind,normal,minShort,targetShort})),
      dominance:rows.reduce((n,row)=>n+row.dominance.length,0)})),
      namedPlacements:report.named.length, namedCandidates:report.named.reduce((n,row)=>n+row.candidates.length,0),
      failures:report.named.filter(r=>!r.candidates.length||r.candidates.some(x=>x.actualId!==x.id||x.rarity!=='origin'||x.slots!==6||x.duplicates.length))},null,2));
  } else console.log(JSON.stringify(report,null,2));
}

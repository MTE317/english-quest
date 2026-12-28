// V3's actual payment/drop/reward rules; independent of the UI and battle engine.
import { STONE_V3 as S } from './adventure-stones-v3-data.js';
export { S as STONE_V3 };
export const stoneV3Active = data => data.balance?.loot_refresh?.adventureV4?.enabled===true && data.balance?.loot_refresh?.adventureStonesV3===true;
export const GRADES = ['low','mid','high'];
export const GRADE_NAMES = ['下級','中級','上級'];
export const STONE_ROLES = ['normal','strong','midboss','boss','bounty','rare'];
const rarityIds=['common','uncommon','rare','epic','legendary','artifact','origin'];
const band = star => star<=2?0:star<=4?1:star<=8?2:3;
export const equipStone = k=>'equipment_stone_'+k;
export const imprintStone = (k,g)=>'imprint_stone_'+k.replace(':','_')+'_'+GRADES[g];
export const luckStone = g=>'star_luck_'+GRADES[g];
export const stoneGrade = id => GRADES.findIndex(g=>id?.endsWith('_'+g));
export const isAdventureStone = id => /^(equipment_stone_|imprint_stone_|adventure_jewel_|star_luck_(low|mid|high)$)/.test(id??'');
export const stoneFamily = id => S.targetFamily[id];
export const STONE_MATERIALS = Object.freeze([
 ...Object.entries(S.equipNames).map(([k,name])=>({id:equipStone(k),name:name+'の魔石',kind:'rarity_crystal',rank:1,stoneType:'equip',description:'全★共通・装備探索に使用（売却不可）'})),
 ...Object.entries(S.imprintNames).flatMap(([k,name])=>GRADES.map((g,i)=>({id:imprintStone(k,i),name:name+'の刻印石（'+GRADE_NAMES[i]+'）',kind:'rarity_crystal',rank:i+1,stoneType:'imprint',grade:i,description:'全★共通・エンチャント指定に使用（売却不可）'}))),
 ...GRADES.map((g,i)=>({id:luckStone(i),name:'星運の魔晶石（'+GRADE_NAMES[i]+'）',kind:'rarity_crystal',rank:i+1,stoneType:'luck',grade:i,description:'全★共通・踏破済み地点のレアリティ上昇に使用（売却不可）'})),
]);
export const stoneEffectCost = (star,key,kind)=>S.cost[key==='enchant'?'imprint':key==='rarity'?'luck':kind==='cloak'?'cloak':'equip'][star-1];
export const stoneOptions = (key,target) => key==='enchant' ? GRADES.map((_,g)=>imprintStone(stoneFamily(target),g))
  : key==='rarity' ? GRADES.map((_,g)=>luckStone(g)) : [equipStone(target.kind)];
export const stoneFocusChance = (grade,matched)=>S.focus[grade]+(matched?.1:0);
export function pickStone(pairs,rng) {
  let roll=rng()*pairs.reduce((n,p)=>n+p[1],0);
  for(const [id,w] of pairs){if(roll<w)return id;roll-=w;}
  return pairs.at(-1)[0];
}
export const stoneEquipmentKind = def => ['head','body','arm'].includes(def?.slot)?def.armorWeight:def?.slot==='cloak'?'cloak':def?.kind;
export function siteStoneProfile(id){return S.site[id]??null;}
export function enemyStoneProfile(id){return S.enemy[id]??null;}
export const siteStoneSources = id => S.direct[id]??null;
const add=(m,id,count=1)=>{m[id]=(m[id]??0)+count;};
function grade(star,role,rng){return pickStone(S.grade[band(star)][STONE_ROLES.indexOf(role)].map((w,i)=>[i,w]),rng);}
function source(site,enemyList,kind,rng){
 const eligible=enemyList.filter(e=>S.enemy[e.id]);
 if(eligible.length&&rng()<(kind==='equip'?.70:.80)){
  const id=pickStone(eligible.map(e=>[e.id,S.roleWeight[e.role]??1]),rng);
  return S.enemy[id][kind];
 }
 return S.site[site][kind];
}
// One roll per victorious battle, not per enemy. Rare defeat is a separate roll.
export function rollBattleStones(site,star,enemies,rng,rare=null) {
 const out={};if(!S.site[site])return out;
 const roll=(list,role,rareReward)=>{
  const i=STONE_ROLES.indexOf(role);if(i<0)return;
  if(rng()<S.battleRates.equip[i])add(out,equipStone(pickStone(source(site,list,'equip',rng),rng)));
  if(rng()<S.battleRates.imprint[i])for(let j=0;j<(role==='bounty'?2:1);j++)add(out,imprintStone(pickStone(source(site,list,'imprint',rng),rng),grade(star,role,rng)));
  if(role==='rare'?rareReward==='crystal':rng()<S.battleRates.luck[i])
    for(let j=0;j<(['rare','bounty'].includes(role)?2:1);j++)add(out,luckStone(grade(star,role,rng)));
 };
 if(enemies.length){const role=enemies.reduce((a,e)=>STONE_ROLES.indexOf(e.role)>STONE_ROLES.indexOf(a)?e.role:a,'normal');roll(enemies,role);}
 if(rare)roll([{id:rare.id,role:'rare'}],'rare',rare.reward);
 return out;
}
export function rollClearStones(site,star,first,effects,rng,choice){
 const p=S.site[site];if(!p)return {};
 const out={};
 if(rng()<.40)add(out,equipStone(pickStone(p.equip,rng)));
 if(rng()<.50)add(out,imprintStone(pickStone(p.imprint,rng),grade(star,'strong',rng)));
 if(first){
  const kind=choice?.kind??effects?.find(e=>e.key==='precise'||e.key==='search')?.target?.kind;
  const family=choice?.family??stoneFamily(effects?.find(e=>e.key==='enchant')?.target);
  add(out,equipStone(S.kindsByStar[star].includes(kind)?kind:p.equip[0][0]));
  add(out,imprintStone(family??p.imprint[0][0],0));
 }
 return out;
}
// Each reward is a single weighted alternative, not independent per grade/family.
// This representation makes preview stable and prevents quote/retry rerolls.
export function stoneSalvageRolls(def,gear,rarity){
 const i=rarityIds.indexOf(rarity),kind=stoneEquipmentKind(def);if(i<0||!S.equipNames[kind])return [];
 const out=[],cat=S.kindCategory[kind],s=S.salvage;
 if(s.equip[cat])out.push({id:equipStone(kind),chance:s.equip[cat]});
 const affixes=Object.keys(gear.affixes??{}).map(stoneFamily).filter(Boolean);
 if(affixes.length){
  const chances={};
  for(const f of affixes)for(let g=0;g<3;g++){
   const id=imprintStone(f,g);
   chances[id]=(chances[id]??0)+s.imprint[i]*(s.family[f]??1)*s.imprintGrade[i][g]/100/affixes.length;
  }
  const choices=Object.entries(chances).filter(([,w])=>w>0);
  const chance=choices.reduce((n,p)=>n+p[1],0);
  if(chance>0)out.push({id:choices[0][0],chance,choices});
 }
 if(s.luck[i]){
  const choices=s.luckGrade[i].map((w,g)=>[luckStone(g),w]).filter(([,w])=>w>0);
  out.push({id:choices[0][0],chance:s.luck[i],choices});
 }
 return out;
}
// Reward selection is limited to approved, actual local sources. Default
// chooses least owned, then most prominent, deterministically. Observation
// has an explicit equipment/low-imprint choice in the guild UI.
export function guildStoneChoices(key){
 const p=S.guild[({'world:map1-5:complete':'world:first5','world:map1-20:complete':'world:all20'})[key]??key];if(!p||p[0]!==-1)return [];
 return [...p[3].map(equipStone),...p[4].map(f=>imprintStone(f,0))];
}
export function guildStoneReward(key,stock={},choice){
 const p=S.guild[({'world:map1-5:complete':'world:first5','world:map1-20:complete':'world:all20'})[key]??key];if(!p)return null;
 const [e,im,l,es,fs]=p,out={};
 const least=ids=>ids.reduce((best,id)=>(stock[id]??0)+(out[id]??0)<(stock[best]??0)+(out[best]??0)?id:best,ids[0]);
 if(e<0){
  const choices=guildStoneChoices(key);if(choice!==undefined&&!choices.includes(choice))throw Error('この調査報酬では選べない素材です。');
  add(out,choice??least(choices));
 }else{
  for(let i=0;i<e;i++)add(out,least(es.map(equipStone)));
  for(const g of im)add(out,least(fs.map(f=>imprintStone(f,g))));
  for(const g of l)add(out,luckStone(g));
 }
 return out;
}

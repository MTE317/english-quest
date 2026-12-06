import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {loadData,rngFor} from '../../../sim/balance.mjs';
import {makeGear,aptitudeMul,armorPieceValue,canEquip,createMember,computeStats} from '../../../game/js/character.js';
import {equipmentBaseMultiplier,equipmentTier} from '../../../game/js/equipment-scaling.js';
import {rollAffixV2} from '../../../game/js/affix-rulebook-v2.js';
import {equipSkill,equipBlock,learnSkill,learnBlock} from '../../../game/js/growth.js';

export const read=n=>JSON.parse(readFileSync(new URL(n,import.meta.url)));
export function csv(name,rows){
  const keys=Object.keys(rows[0]);
  const cell=v=>'"'+String(v==null?'':typeof v==='object'?JSON.stringify(v):v).replaceAll('"','""')+'"';
  writeFileSync(new URL('./results/'+name,import.meta.url),[keys.join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\n')+'\n');
}
export const data=loadData({worldLayout:'map5'});
data.combatRulebook={...data.combatRulebook,activeGeneration:1};
data.equipmentRules={...data.equipmentRules,activeHandsGeneration:1,activeAffixGeneration:2,handsGenerations:{1:{...data.equipmentRules.handsGenerations[1]}}};
export const master=read('./results/master.json');
export const arms=read('../individual-equipment-20261206/results/equipment.json');
const armorById=new Map(master.map(g=>[g.id,g]));
// Use the installed R7a registry (including 129 new IDs), and overlay only this proposal in memory.
for(const w of arms){
  const def=data.individualEquipment.definitions.get(w.id);
  assert(def&&def.individualHands===w.hands,w.id);
  data.equipment.set(w.id,def);
  if(w.slot==='weapon')data.equipmentRules.handsGenerations[1][w.id]=def.individualHands;
}
for(const g of master){
  data.equipment.set(g.id,{...data.equipment.get(g.id),id:g.id,name:g.name,star:g.star,slot:g.slot,
    armorWeight:['head','body','arm'].includes(g.slot)?g.category:null,kind:g.slot==='accessory'?g.category:null,
    affixV2Unavailable:false,excludedCommonIds:Object.keys(g.fixed),intrinsicEffects:g.fixed,uniquePool:g.uniquePool,unique:g.group==='unique',recipeId:g.recipe??undefined});
  data.individualEquipment.definitions.set(g.id,data.equipment.get(g.id));
  if(g.group!=='generic')rollAffixV2(data,data.equipment.get(g.id),'unique',rngFor(779));
}
export const kitSlots=['head','body','arm','cloak','accessory1','accessory2'];
const generic=new Map(master.filter(g=>g.group==='generic'&&!g.successor).map(g=>[[g.star,g.slot,g.category].join('/'),g]));
const weapons=arms.filter(w=>w.class==='generic'&&w.newDrop);
export const getGeneric=(star,slot,cat)=>generic.get([star,slot,cat].join('/'));
export function member(job,level,hand){
  const m=createMember(data,{}, {job,name:data.jobsById.get(job).name,icon:'human_01'},0);
  Object.assign(m,{lv:level,ap:10000,combatRulesGeneration:1,equipmentRulesGeneration:1});
  if(hand==='dual'){
    // Acquired on thief, then inherited. Same legal passive and capacity for every job.
    const id='thief_P06';m.learned.push(id);equipSkill(data,m,id);
  }
  const skills=[...data.skills.values()].filter(s=>s.job===job&&!s.isFinal);
  skills.sort((a,b)=>Number(/盾打ち|シールドバッシュ|回復|ヒール|毒/.test(b.name))-Number(/盾打ち|シールドバッシュ|回復|ヒール|毒/.test(a.name)));
  for(const sk of skills){
    if(!m.learned.includes(sk.id)&&!learnBlock(data,m,sk))learnSkill(data,m,sk.id);
    if(m.learned.includes(sk.id)&&!equipBlock(data,m,sk))equipSkill(data,m,sk.id);
  }
  return m;
}
export function chooseArms(m,star,hand){
  const pref=data.jobsById.get(m.job).sWeapons;
  const hands=hand==='two'?2:1;
  const options=weapons.filter(w=>w.star===star&&w.slot==='weapon'&&w.hands===hands);
  const main=hand==='dual'?options.find(w=>w.kind==='dagger'):(options.find(w=>pref.includes(w.kind))??[...options].sort((a,b)=>aptitudeMul(data,m.job,data.equipment.get(b.id))-aptitudeMul(data,m.job,data.equipment.get(a.id)))[0]);
  const off=hands===2?null:hand==='dual'?main:weapons.find(w=>w.star===star&&w.kind===hand&&w.slot==='shield');
  assert(main && (hands===2||off));
  return [main,off];
}
export function fit(m,{star,weight,hand,quality='rare',enh=0,shop=1,seed=100,version='final',special={},withRolls=true}){
  const [main,off]=chooseArms(m,star,hand);
  const defs={weapon:main.id,offhand:off?.id??null};
  for(const slot of kitSlots){
    const cat=slot==='accessory1'?'ring':slot==='accessory2'?'charm':slot==='cloak'?'cloak':weight;
    defs[slot]=special[slot]??getGeneric(star,slot.startsWith('accessory')?'accessory':slot,cat).id;
  }
  const game={nextUid:1};
  for(const [i,[slot,id]] of Object.entries(defs).entries()){
    if(!id){m.equip[slot]=null;continue;}
    const def=data.equipment.get(id),g=armorById.get(id);
    const rarity=def.unique||def.recipeId?'unique':quality;
    const rolled=withRolls?rollAffixV2(data,def,rarity,rngFor(seed+3491*i),{mul:data.affixV2.workshop[shop-1]}):{affixes:{},origins:{}};
    const gear=makeGear(game,id,{rarity,enh,affixes:rolled.affixes,affixOrigins:rolled.origins,effectSchema:2,affixGeneration:2});
    if(g){
      const scale=equipmentBaseMultiplier(data,def,gear)*(1+enh*data.balance.enhance_value_per_level);
      const aptitude=aptitudeMul(data,m.job,def);
      const out={};
      if(version!=='legacyBase'){
        // Adapter expresses ONLY the delta against the old base as flat offsets in the fixture.
        // Engine still owns percentages, R4 speed, shields, enchant/skill caps and battle order.
        for(const [stat,base] of Object.entries(g.base))out[stat]=base*scale*aptitude;
        if(def.armorWeight){
          if(version==='first'&&g.category==='heavy')out.DEF*=1.55;
          if(version==='first'&&g.category==='light')out.MAG*=2.5;
          const old=armorPieceValue(data,m,gear);out.DEF=(out.DEF??0)-old;out.RES=(out.RES??0)-old;
        }else if(slot==='cloak')out.RES-=equipmentTier(data,def.star).armorBase*.3*scale;
      }
      gear.enchants=Object.entries(out).map(([stat,value])=>({stat,value}));
    }
    m.equip[slot]=gear;
    assert(canEquip(data,m,slot,gear).ok, m.job+'/'+slot+'/'+id);
  }
  return computeStats(data,m);
}

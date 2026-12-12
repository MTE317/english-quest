// #515/#516 partial bridge. Use --mode=partial or --mode=control inside a paired run.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canEquip, maxHp,maxMp } from '../../js/character.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { chooseAction } from '../../../sim/balance.mjs';
import { createStage7, startStage7Battle, stage7Options, stage7Resolve,
  STAGE7_GENERATION, capacity } from '../combat-stage7/runtime.mjs';

const MASTER = process.env.EQ_STAGE7_MASTER
  ? JSON.parse(readFileSync(process.env.EQ_STAGE7_MASTER,'utf8')) : null;
const sessions = new WeakMap(); // fixture installs module-local data; battle clone gets overridden game value.
const controls = new WeakMap();
export const partialModes = ['control','partial'];

export function sourcePair(base,args) {
  if(!controls.has(base))controls.set(base,new Map());
  const cache=controls.get(base), key=[args.star,args.quality,args.enhancement].join(':');
  if(cache.has(key))return cache.get(key);
  assert(!args.buildId,'complete #514 builds are not executable in the partial bridge');
  const control=args.liveFixture(base,args);
  const initial=createStage7(base,control.g,{verification:true,sources:MASTER??undefined});
  const trims=[];
  for(const [i,m] of initial.game.party.entries()) {
    for(const slot of ['arm','head','body','offhand']){
      if(equipmentWeight(initial.data,m).ok)break;
      if(m.equip[slot]){
        trims.push([i,m.job,slot,m.equip[slot].id]);
        m.equip[slot]=null;control.g.party[i].equip[slot]=null;
      }
    }
    assert(equipmentWeight(initial.data,m).ok,m.job);
    for(const [slot,gear] of Object.entries(m.equip))if(gear)assert(canEquip(initial.data,m,slot,gear).ok,`${m.job}:${slot}`);
  }
  const loadout=[], gearRarities={}, gearEnhancements={}, gearRows=[];
  for(const [i,m] of initial.game.party.entries()) {
    const c=control.g.party[i];
    for(const [data,member] of [[base,c],[initial.data,m]]){member.hp=maxHp(data,member);member.mp=maxMp(data,member);}
    for(const [slot,g] of Object.entries(c.equip))if(g){
      const rarity=g.rarity??'not-set';
      gearRarities[rarity]=(gearRarities[rarity]??0)+1;
      gearEnhancements[g.enh??0]=(gearEnhancements[g.enh??0]??0)+1;
      gearRows.push({member:i,slot,id:g.id,rarity,enhancement:g.enh??0,affixes:Object.assign({},g.affixes??{})});
    }
    const ids=[...(m.loadout.actions??[]),...(m.loadout.passives??[])];
    const unmapped=ids.filter(id=>!initial.skills.has(id));
    const counts=capacity(initial.data,m);
    loadout.push({job:m.job,known:ids.length,unmapped,capacity:counts,weight:equipmentWeight(initial.data,m).total,
      ultimateSlots:m.stage7.ultimates.length,skillIds:ids});
  }
  sessions.set(initial.data,initial);
  const shared={trims,loadout,gearRarities,gearEnhancements,gearRows,unresolved:initial.unresolved.reduce((counts,{reason})=>({
    ...counts,[reason]:(counts[reason]??0)+1}),{})};
  const applied={control:'live formulas and skills; weight-incompatible gear removed identically in both arms',
    partial:'new job grades/MP, weight, C50, retuned numeric overlap; legacy actions/effects otherwise retained'};
  const result={
    control:{...control,applied:applied.control,loadout:shared},
    partial:{data:initial.data,g:initial.game,applied:applied.partial,loadout:shared}
  };
  cache.set(key,result);return result;
}
const session=(data,game)=>({...sessions.get(data),game});
export function makePairedAdapter(mode, {enemySplit=false}={}) {
  assert(partialModes.includes(mode),mode);
  assert(typeof enemySplit==='boolean'&&!(mode==='control'&&enemySplit),'enemy split requires the isolated Stage 7 arm');
  if(mode==='control')return {label:'paired-live-control',fixture:(base,args)=>sourcePair(base,args).control,
    isIntegratedBattle:({b})=>b.stage7Generation==null};
  return {label:enemySplit?'stage7-partial-incoming-split':'stage7-partial-bridge',fixture:(base,args)=>sourcePair(base,args).partial,
    isIntegratedBattle:({b})=>b.stage7Generation===STAGE7_GENERATION&&b.combatFormula?.equipmentElements==='C50'&&b.combatFormula.enemySplit===enemySplit,
    engine:{
      createBattle:(data,game,options)=>startStage7Battle(session(data,game),options,{enemySplit}),
      actionOptions:(data,game,b,i)=>stage7Options(session(data,game),b,i),
      resolveAction:(data,game,b,cmd,question,correct)=>stage7Resolve(session(data,game),b,cmd,question,correct),
      chooseAction
    }};
}

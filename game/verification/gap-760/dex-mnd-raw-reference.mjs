
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {formations,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle} from '../../js/battle.js';
import {gearDef,canEquip,maxHp,maxMp,equipmentRequiredLevel} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
assert(process.argv[2],'pass the directory containing the #764 artifact directories');
const root=resolve(process.argv[2]);
const groups=new Set(['natural-standard-65-balanced','natural-standard-80-balanced','natural-tactical-80-balanced']);
const rate=80;
const dataset=[];
for(const grp of readdirSync(root).filter(n=>groups.has(n)).sort()){
 for(const file of readdirSync(resolve(root,grp)).filter(n=>['7801.json','7901.json'].includes(n)).sort()){
  const d=JSON.parse(readFileSync(resolve(root,grp,file),'utf8'));
  for(const f of Object.values(d.results))for(const r of f.runs)for(const s of r.step5Snapshots){
   if(s.stage!=='S0'||![3,5,7].includes(s.star))continue;
   assert.equal(s.source.campaignCommit,'b99eade1c20dd2aff9f20362ba7b5ed94a986522');
   assert.equal(s.diary,false);
   dataset.push({group:grp,s});
  }
 }
}
const live=await loadLiveData(),data=liveStats(live),rules=activeWorldEnemyCombatRules(live);

import {computeStats,dexWeaponReference,mndHealingBase,spellPower} from '../../js/character.js';
const output=[];
for(const {group,s} of dataset)for(const m of s.game.party){
 const st=computeStats(data,m),w=m.equip.weapon;
 const actual=dexWeaponReference(data,m,w,st),without=dexWeaponReference(data,m,w,{...st,dex:0});
 const power=actual.ability+actual.power,powerDex=actual.ability-without.ability;
 const spell=spellPower(data,m),heal=mndHealingBase(data,st.mnd,spell);
 output.push({star:s.star,group,job:m.job,lv:m.lv,stats:[st.dex,st.mnd],power,powerDex,powerPart:actual.power,heal,healSpell:heal-st.mnd});
}
const stats={};const med=a=>+(a.sort((x,y)=>x-y)[Math.floor((a.length-1)/2)]??0).toFixed(2);
for(const o of output){
 for(const group of [(o.job==='white_mage'?'healer':(['warrior','knight','thief','hunter','monk'].includes(o.job)?'physical':'other')),o.job]){
  const k=[o.star,group].join(':');const t=stats[k]??=[];
  t.push(o);
 }
}
console.log(JSON.stringify({states:dataset.length,sample:Object.fromEntries(Object.entries(stats).map(([k,a])=>[k,[a.length,med(a.map(o=>100*o.powerDex/o.power)),med(a.map(o=>100*o.powerPart/o.power)),med(a.map(o=>o.stats[1])),med(a.map(o=>o.heal)),med(a.map(o=>100*o.healSpell/o.heal))]]))}));

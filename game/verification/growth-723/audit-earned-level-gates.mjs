// Audit earned snapshots against the current game equipment transaction.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {basename,dirname} from 'node:path';
import {canEquip,equipmentRequiredLevel,gearDef,slotAcceptsGear,SLOTS} from '../../js/character.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';

const [head,out,...files]=process.argv.slice(2);
assert.match(head,/^[0-9a-f]{40}$/);
assert(out&&files.length);
const data=await loadLiveData({publishEquipment:true});
const withoutLv={...data,balance:{...data.balance,equipment_level_requirements:false}};
const tally=(values)=>values.reduce((total,n)=>total+n,0);
const profiles=new Set();
const rows=[];
const campaignRows=[];
for(const file of files){
 const label=basename(dirname(file));
 const match=/^stages-(standard|normal-only|beginner|tactical|collector)-(65|80|95)-(balanced|physical|magic|defense|control)-(4501|4701)$/.exec(label);
 assert(match,'unexpected artifact: '+label);
 const [,policy,rate,composition,seedGroup]=match;
 const j=JSON.parse(readFileSync(file,'utf8'));
 assert.equal(j.commit,head);
 assert.equal(j.publicAudit,true);
 assert.equal(j.economyStep4.arm,'A');
 const finalGoal=j.goalIds?.at(-1);
 assert(finalGoal,'recorded final campaign objective required');
 for(const p of Object.values(j.results))for(const r of p.runs){
  const key=label+':'+r.seedIndex;
  assert(!profiles.has(key),'duplicate campaign '+key);profiles.add(key);
  const seen=new Set();
  const final=r.eq683.final;
  const wins=r.eq683.arena?.filter(a=>a.outcome==='win')??[];
  campaignRows.push({key,policy,rate:Number(rate),composition,seedGroup:Number(seedGroup),battles:r.battles,questions:r.asked,
    wins:r.wins,wipes:r.wipes,trips:r.trips,halt:r.halt,finalLevel:final?.lv,finalGold:final?.gold,finalAp:final?.ap,
    arenaWins:wins.length,finalGoalCleared:r.naturalAcceptance.clears.some(c=>c.site===finalGoal&&c.star===7&&c.bossDefeated===true)});
  for(const s of r.step5Snapshots){
   assert.equal(s.source.campaignCommit,head);
   assert.equal(s.diary,false);
   assert.equal(s.game.party.length,6);
   assert.equal(s.composition,composition);
   const stageKey=s.star+':'+s.stage;assert(!seen.has(stageKey),'duplicate stage '+stageKey);seen.add(stageKey);
   const party=s.game.party;
   const equipped=party.flatMap(m=>Object.entries(m.equip??{}).flatMap(([slot,item])=>{
    if(!item)return [];
    const d=gearDef(data,item);
    assert(d,'missing equipped '+item.id);
    const required=equipmentRequiredLevel(d,data);
    assert(m.lv>=required,'fresh-run equipped below required level: '+item.id);
    return [{slot,star:d.star,enh:item.enh??0}];
   }));
   for(const [i,m] of party.entries())assert.equal(s.metrics.apStarting[i]+s.metrics.apEarned[i]-s.metrics.apSpent[i],m.ap);
   const gate={total:0,equippable:0,levelOnly:0,mixedOrOther:0,slotLevelOnly:0};
   for(const item of s.game.storage.gear){
    const d=gearDef(data,item);
    assert(d,'missing stored '+item.id);
    if(d.star!==s.star)continue;
    gate.total++;
    const eligibleSlots=party.flatMap(m=>SLOTS.filter(slot=>slotAcceptsGear(slot,d)).map(slot=>[m,slot]));
    const decisions=eligibleSlots.map(([m,slot])=>[canEquip(data,m,slot,item).ok,canEquip(withoutLv,m,slot,item).ok]);
    const levelOnly=decisions.filter(([now,noLv])=>!now&&noLv).length;
    gate.slotLevelOnly+=levelOnly;
    if(decisions.some(([now])=>now))gate.equippable++;
    else if(levelOnly)gate.levelOnly++;
    else gate.mixedOrOther++;
   }
   assert.equal(gate.total,gate.equippable+gate.levelOnly+gate.mixedOrOther);
   rows.push({key,policy,rate:Number(rate),composition,seedGroup:Number(seedGroup),star:s.star,stage:s.stage,
    battles:s.metrics.battles,questions:s.metrics.questions,trips:s.metrics.trips,
    levels:party.map(m=>m.lv),gold:s.goldSpendable,apEarned:tally(s.metrics.apEarned),apSpent:tally(s.metrics.apSpent),
    apUnused:tally(s.metrics.apRemaining),currentGear:equipped.filter(i=>i.star===s.star).length,
    sameStarRepairs:equipped.filter(i=>i.star===s.star&&i.enh>0).length,gate});
  }
 }
}
writeFileSync(out,JSON.stringify({head,rows,campaigns:campaignRows},null,2)+'\n');
console.log(JSON.stringify({campaigns:campaignRows.length,snapshots:rows.length,levelBlocked:rows.filter(r=>r.gate.levelOnly>0).length}));

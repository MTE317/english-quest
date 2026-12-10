// Count actual attempts to teach/select abilities as well as boss outcomes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const files=process.argv.slice(2);
assert(files.length);
const all=[];
const counters=['black_mage_A03','black_mage_A08','black_mage_A09','knight_A10'];
for(const filename of files){
 const batch=JSON.parse(readFileSync(filename,'utf8'));
 for(const [caseName,{runs}] of Object.entries(batch.results)){
  runs.forEach((run,i)=>{
   const altar=(run.lateTrace??[]).filter(x=>x.site==='map4_firmament_altar');
   const orion=altar.filter(x=>x.foes.some(e=>e.id==='map4_canopy_orion'));
   const state=run.bossStates?.find(x=>x.site==='map4_firmament_altar'&&x.floor===3);
   const knight=state?.game.party.find(p=>p.job==='knight');
   const amounts=xs=>Object.fromEntries(counters.map(id=>[id,xs.reduce((acc,x)=>acc+(x.queued[id]??0),0)]));
   const totalStart=(rows,stat,maxStat)=>rows.length
    ? +(rows.reduce((n,r)=>n+100*r.before.reduce((s,p)=>s+p[stat],0)/r.before.reduce((s,p)=>s+p[maxStat],0),0)/rows.length).toFixed(2)
    : null;
   all.push({case:caseName,seed:batch.seedStart+i,battles:run.battles, star6:run.firstByStar?.['6']?.battle??null,
    ridgeClear:run.milestones[5]?.battle??null,altarClear:run.milestones[6]?.battle??null,star7:run.firstByStar?.['7']?.battle??null,
    orionAttempts:orion.length,orionWins:orion.filter(x=>x.outcome==='win').length,orionLosses:orion.filter(x=>x.outcome==='lose').length,
    firstOrion:orion[0]?.battle??null,orionStartHp:totalStart(orion,'hp','maxHp'),orionStartMp:totalStart(orion,'mp','maxMp'),
    knightWeapon:knight?.equip?.weapon?.id??null,knightShield:knight?.equip?.offhand?.id??null,
    shieldPreparations:run.economy.altarShield?.prepared??0,
    orionSkills:amounts(orion),learnedAtFirst:state?Object.fromEntries(counters.map(id=>[
     id,state.game.party.some(p=>p.learned?.includes(id))])):null,
    equippedAtFirst:state?Object.fromEntries(counters.map(id=>[
     id,state.game.party.some(p=>p.loadout?.actions?.includes(id))])):null,
    altarFloorSix:altar.filter(x=>x.floor===6).map(x=>[x.battle,x.outcome]),
    gold:run.final.gold,shop:-(run.economy.buyItems?.gold??0),wipes:run.wipes});
  });
 }
}
console.log(JSON.stringify(all.sort((a,b)=>a.case.localeCompare(b.case)||a.seed-b.seed),null,2));

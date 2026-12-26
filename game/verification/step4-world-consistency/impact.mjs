// Controlled, repeatable before/after combat smoke. Not an earned-play or target-win-rate calibration.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEncounter} from '../../js/encounter.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,formations,makeFixtureGear,prepareBenchmarkEnemies,profiles} from '../star-winrate/measure.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {canEquip,maxHp,maxMp,computeStats} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,finishBattle} from '../../js/battle.js';
import {chooseAction} from '../../../sim/balance.mjs';

const live=await loadLiveData(),pin={};
pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin), rules=activeWorldEnemyCombatRules(data);
const n=Number(process.argv[2]??4);
assert(Number.isInteger(n)&&n>0);
const battle=(setup,node,entry)=>{
  const game=structuredClone(setup), combat={...rules,dungeonId:node.id,floor:entry.floor};
  const b=createBattle(data,game,{enemies:prepareBenchmarkEnemies(entry.foes,combat),seed:entry.seed,firstBattle:true,canFlee:false});
  let ticks=0,questions=0,blocked=0;
  while(!b.result&&ticks++<1500&&questions<400){
    if(!nextTurn(data,game,b))break;
    if(!prepareQuizAction(data,game,b))continue;
    const i=b.turn.i;
    let action=chooseAction(data,game,b,actionOptions(data,game,b,i),{supportAware:true});
    if(b.enemies.some(e=>e.redesignCharge?.round===b.round&&e.redesignCharge.targets.includes(i)))action={type:'redesignGuard'};
    setPending(b,action,{wordId:'step2-equipment-audit'});
    questions++;
    if(resolvePending(data,game,b,true)?.blocked)blocked++;
  }
  const win=b.result==='win';
  if(win)finishBattle(data,game,b);
  return {win,questions,blocked,timeout:!['win','lose'].includes(b.result),
    hp:game.party.reduce((a,m)=>a+Math.max(0,m.hp),0)/game.party.reduce((a,m)=>a+maxHp(data,m),0),
    mp:game.party.reduce((a,m)=>a+Math.max(0,m.mp),0)/game.party.reduce((a,m)=>a+maxMp(data,m),0)};
};
const targets=JSON.parse(readFileSync(new URL('./affected.json',import.meta.url)));
for(let star=1;star<=12;star++){
  const base=profiles.find(p=>p.star===Math.min(8,star)&&p.stage===2);
  const p={...base,star,lv:base.lv+Math.max(0,star-8)*10,ap:base.ap+Math.max(0,star-8)*500};
  const {game}=fixture(data,p,{supplies:'shop'});
  if(star>=8){
    const m=game.party.find(m=>m.job==='white_mage');
    const def=data.equipment.get('staff_2h_s'+star);
    const gear=makeFixtureGear(data,game,m,def,2,5,p,1000+star);
    assert(gear);
    for(const slot of ['arm','head','offhand'])if(!canEquip(data,m,'weapon',gear).ok)m.equip[slot]=null;
    assert(canEquip(data,m,'weapon',gear).ok);
    m.equip.weapon=gear;
    assert(equipmentWeight(data,m).ok);
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  const results=[];
  for(const role of ['normal','boss']){
    for(const node of data.worldRoutes.nodes.filter(x=>x.rank===star)){
      const entries=formations(data,node,n,876)[role].slice(0,n);
      if(!entries.length)continue;
      for(const entry of entries)results.push({role,...battle(game,node,entry)});
      break;
    }
  }
  assert(results.some(x=>x.role==='normal')&&results.some(x=>x.role==='boss'),String(star));
  const m=game.party.find(m=>m.job==='white_mage'),stats=computeStats(data,m);
  const mean=(k,rows=results)=>+(rows.reduce((s,x)=>s+x[k],0)/rows.length).toFixed(3);
  for(const target of targets){
    const node=data.worldRoutes.nodes.find(x=>x.id===target.site);
    if(node.rank!==star)continue;
    const rows=data.dungeonFloors.filter(r=>r.dungeonId===node.id);
    let forced=[];
    for(const row of rows){
      const f=row.worldEncounter?.formation;
      if(!f)continue;
      let c=0;
      const total=Object.values(f.counts).reduce((a,b)=>a+b,0);
      for(const [count,w] of Object.entries(f.counts)){
        const first=(c+w/2)/total;c+=w;
        const ps=f.patterns.filter(p=>p.count===Number(count)&&p.weight>0);
        const sum=ps.reduce((a,p)=>a+p.weight,0);let q=0;
        for(const p of ps){
          const second=(q+p.weight/2)/sum;q+=p.weight;
          if(p.enemies.includes(target.id))forced.push({row,p,first,second});
        }
      }
    }
    assert(forced.length,JSON.stringify(target));
    const rs=[];
    for(let i=0;i<n;i++){
      const {row,p,first,second}=forced[Math.floor(i*forced.length/n)];
      const draws=[first,second];
      const foes=makeEncounter(data,node.id,row.floor,()=>draws.shift()??0,{rowOverride:row});
      assert.equal(foes[0].formationId,p.id);
      rs.push(battle(game,node,{foes,floor:row.floor,seed:8261+i}));
    }
    console.log(JSON.stringify({target,star,samples:rs.length,wins:rs.filter(x=>x.win).length,questions:mean('questions',rs),hp:mean('hp',rs),mp:mean('mp',rs),timeouts:rs.filter(x=>x.timeout).length}));
  }

  console.log(JSON.stringify({star,lv:p.lv,ap:p.ap,healerMnd:stats.mnd,healerMp:stats.mp,
    samples:results.length,wins:results.filter(x=>x.win).length,normalWins:results.filter(x=>x.role==='normal'&&x.win).length,
    bossWins:results.filter(x=>x.role==='boss'&&x.win).length,questions:mean('questions'),hp:mean('hp'),mp:mean('mp'),
    timeouts:results.filter(x=>x.timeout).length,blocked:results.reduce((a,x)=>a+x.blocked,0)}));
}

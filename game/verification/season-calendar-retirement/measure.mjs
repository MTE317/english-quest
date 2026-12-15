// Real battle engine, shared S0/S1/S2 fixture and action policy. No gameplay mutation.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,profiles,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {makeWorldBountyOffer} from '../../js/encounter.js';
import {createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending} from '../../js/battle.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';
const live=await loadLiveData(), pin={}; pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin);
const ids=['wandering_armor','thunderbird'];
const rows=[];
for(const id of ids) {
 const site=data.worldRoutes.nodes.find(n=>n.bounties.some(b=>b.id===id));
 const candidates=data.worldRoutes.nodes.filter(n=>n.rank===site.rank).flatMap(n=>n.bounties.filter(b=>!ids.includes(b.id)).map(b=>({site:n,b})));
 const control=candidates[0];
 for(const [label,n,option] of [['new',site,site.bounties.find(b=>b.id===id)],['control',control.site,control.b]]) {
  for(const profile of profiles.filter(p=>p.star===site.rank&&[0,1,2].includes(p.stage))) {
   const setup=fixture(data,profile), stats={n:0,wins:0,timeouts:0,rounds:0,ko:0,questions:0};
   for(let seed=1;seed<=20;seed++) {
    const g=structuredClone(setup.game),row=data.dungeonFloors.find(r=>r.dungeonId===n.id&&r.floor===option.floors[(seed-1)%option.floors.length]);
    const offer=makeWorldBountyOffer(data,n.id,row,option,undefined,rngFor(seed*1009));
    const foes=prepareBenchmarkEnemies(offer.enemies,{...activeWorldEnemyCombatRules(data),dungeonId:n.id,floor:row.floor});
    const battle=createBattle(data,g,{enemies:foes,seed:seed*1381,firstBattle:true,canFlee:false});
    let ticks=0,questions=0;const answer=rngFor(seed*167);
    while(!battle.result&&ticks++<1500&&questions<400) {
      if(!nextTurn(data,g,battle)) break;
      if(!prepareQuizAction(data,g,battle))continue;
      const i=battle.turn.i,o=actionOptions(data,g,battle,i);
      let action=chooseAction(data,g,battle,o,{supportAware:true});
      if(battle.enemies.some(e=>e.redesignCharge?.round===battle.round&&e.redesignCharge.targets.includes(i)))action={type:'redesignGuard'};
      setPending(battle,action,{wordId:'verification'});resolvePending(data,g,battle,answer()<.8);questions++;
    }
    stats.n++;stats.wins+=Number(battle.result==='win');stats.timeouts+=Number(!['win','lose'].includes(battle.result));stats.rounds+=battle.round;
    stats.ko+=g.party.filter(m=>m.hp<=0).length;stats.questions+=questions;
   }
   rows.push({id,comparison:label,stage:profile.stage,...stats,meanRounds:stats.rounds/stats.n,meanKO:stats.ko/stats.n,meanQuestions:stats.questions/stats.n});
   console.log(JSON.stringify(rows.at(-1)));
  }
 }
}

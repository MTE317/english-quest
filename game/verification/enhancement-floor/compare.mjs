// Paired current-engine difficulty sample: identical gear, enemies and random seeds
// before/after the enhancement change. Not a natural progression simulation.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture, formations, prepareBenchmarkEnemies, profiles, spec} from '../star-winrate/measure.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {computeStats} from '../../js/character.js';
import {createBattle} from '../../js/battle.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';

const data=liveStats(await loadLiveData()), rules=activeWorldEnemyCombatRules(data);
spec.jobs=defaultPartySpecs(data).map(m=>m.job);
const stars=process.env.STARS?.split(',').map(Number)??Array.from({length:12},(_,i)=>i+1);
const forms=Number(process.env.FORMS??2);
for(const star of stars){
  // ★8〜12 extend the final existing AP fixture; no extra speculative AP earned.
  const p=profiles.find(x=>x.star===star&&x.stage===2)??profiles.find(x=>x.star===7&&x.stage===2);
  const sites=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
  const selected=sites.length>1?[sites[0],sites.at(-1)]:sites;
  const encounters=selected.flatMap(node=>Object.entries(formations(data,node,forms,27182))
    .flatMap(([role,rows])=>rows.slice(0,forms).map((row,index)=>({node,role,row,index}))));
  for(const enh of [0,5,10]){
    const {game}=fixture(data,{...p,star,stage:2,lv:(star-1)*10+5,offset:0,rarities:[[2,100]],enh:[enh],useful:.5},{supplies:'starter-budget'});
    const stats=game.party.map(m=>computeStats(data,m));
    console.log(JSON.stringify({type:'stats',star,enh,stats}));
    for(const {node,role,row,index} of encounters){
      const g=structuredClone(game),seed=seedFor('enhancement-floor',star,node.id,role,index);
      const enemies=prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:node.id,floor:row.floor});
      const battle=createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
      const r=runBattle(data,g,battle,seed,1,'standard',{maxQuestions:200});
      console.log(JSON.stringify({type:'battle',star,enh,site:node.id,role,index,win:r.outcome==='win',outcome:r.outcome,questions:r.questions,ko:r.knockouts,hp:r.hpRemainingPct,mp:r.mpRemainingPct}));
    }
  }
}

// 正答率100%、初期6職、敵編成内の最高Lvに揃える。通常戦・賞金首・固定戦は独立に測定。
import {makeEncounter} from '../../js/encounter.js';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture, formations, prepareBenchmarkEnemies, profiles, spec} from '../star-winrate/measure.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle} from '../../js/battle.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {runBattle, seedFor} from '../difficulty-step5/replay-combat.mjs';

const data = liveStats(await loadLiveData());
const rules = activeWorldEnemyCombatRules(data);
spec.jobs = defaultPartySpecs(data).map(m => m.job);
const trials = Number(process.argv[2] ?? 32);
assert(Number.isSafeInteger(trials) && trials > 0);
for (const node of data.worldRoutes.nodes.filter(n=>[6,7,8,9,10,11,12,13,14,15,16,17].includes(n.region))) {
  if (process.argv[3] && node.key !== process.argv[3]) continue;
  const star = node.rank;
  // 群体だけを抽出する場合は戦闘番号と人数を固定し、通常の編成抽選を通す。
  const pools = formations(data,node,trials,617);
  if (process.argv[4] === 'swarm') {
    assert.equal(node.key,'55');
    const foes=makeEncounter(data,node.id,4,()=>0.999);
    assert.equal(foes.length,5);
    pools.swarm=Array.from({length:trials},()=>({foes,floor:4}));
  }
  for (const [role,rows] of Object.entries(pools)) {
    if (!rows.length || (process.argv[4] && role !== process.argv[4])) continue;
    assert.equal(rows.length,trials);
    for (const stage of [1,2,3]) {
      // ★9〜12は★8の装備構成とAP予算を共用し、装備の★とLvのみ引き上げる。
      const profile = {...profiles.find(p => p.star === Math.min(star,8) && p.stage === stage),star};
      const parties = new Map();
      let wins = 0, questions = 0;
      for (const [i,row] of rows.entries()) {
        const lv = Math.max(...row.foes.map(e=>e.lv));
        if (!parties.has(lv)) parties.set(lv,fixture(data,{...profile,lv},{supplies:'starter-budget'}).game);
        const g = structuredClone(parties.get(lv));
        const seed = seedFor('map'+node.region,node.key,role,i);
        const enemies = prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:node.id,floor:row.floor});
        const b = createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
        const r = runBattle(data,g,b,seed,1,'standard',{maxQuestions:600});
        assert.equal(r.questions,r.correct);
        assert(['win','loss'].includes(r.outcome));
        wins += Number(r.outcome==='win');
        questions += r.questions;
      }
      console.log(JSON.stringify({site:node.key,role,stage,trials,wins,questions}));
    }
  }
}

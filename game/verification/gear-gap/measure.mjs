// Single battles against published formations. No simulated damage modifiers.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture, formations, prepareBenchmarkEnemies, profiles, spec} from '../star-winrate/measure.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle, makeEnemy} from '../../js/battle.js';
import {applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {JOB_ARENA_TIERS, grantArenaJobs} from '../../js/arena-jobs.js';
import {runBattle, seedFor} from '../difficulty-step5/replay-combat.mjs';

const star = Number(process.argv[2]);
const quality = process.argv[3] ?? 'common';
const count = Number(process.argv[4] ?? 60);
assert(Number.isInteger(star) && star>=3 && star<=7);
assert(['common','rare3'].includes(quality) && Number.isSafeInteger(count) && count>0);
const data = liveStats(await loadLiveData());
const rules = activeWorldEnemyCombatRules(data);
spec.jobs = defaultPartySpecs(data).map(m=>m.job);
const profile = profiles.find(p=>p.star===star && p.stage===1);
const parties = new Map();
function party(lv, gear, arena) {
  const key = [lv, gear, arena].join(':');
  if (!parties.has(key)) {
    const rare = quality==='rare3';
    const {game,snapshot} = fixture(data, {
      ...profile, lv, offset:gear-star, rarities:[[rare?2:0,100]], enh:[rare?3:0], useful:rare?1:0,
    }, {supplies:'starter-budget'});
    assert.deepEqual(game.party.map(m=>m.job), spec.jobs);
    for (const m of snapshot) {
      for (const slot of ['weapon','body','head','arm']) {
        assert.equal(m.gear[slot]?.star, gear, m.job+' '+slot+' ★'+gear);
      }
    }
    if (arena) for (const tier of JOB_ARENA_TIERS.slice(0,star-1)) grantArenaJobs(data,game,tier.id);
    parties.set(key,game);
  }
  return structuredClone(parties.get(key));
}
const groups = new Map();
const salt = 1221;
for (const node of data.worldRoutes.nodes.filter(n=>!n.pending && n.rank===star)) {
  for (const [role,rows] of Object.entries(formations(data,node,6,salt))) {
    if (!rows.length) continue;
    if (!groups.has(role)) groups.set(role,[]);
    for (const row of rows) groups.get(role).push({site:node.id, ...row});
  }
}
const tier = JOB_ARENA_TIERS.find(t=>t.rank===star);
if (tier) {
  const foes = [makeEnemy(data,tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
  applyEnemyConcepts(rules,foes);
  groups.set('arena',[{site:tier.id,foes}]);
}
assert(groups.has('normal'));
for (const [role,rows] of groups) {
  const arena = role==='arena';
  for (let gear=star-2; gear>=1; gear--) {
    const result = {star,role,gear,quality,n:0,wins:0,timeouts:0,questions:0};
    for (let i=0; i<Math.max(count,rows.length); i++) {
      const row = rows[i%rows.length];
      const seed = seedFor('gear-gap',salt,star,role,row.site,i);
      const enemies = arena ? structuredClone(row.foes) :
        prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:row.site,floor:row.floor});
      for (const e of enemies) assert.equal(e.gearGapStar,star,row.site+' '+e.monsterId);
      const g = party(Math.max(...enemies.map(e=>e.lv)),gear,arena);
      const b = createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
      const r = runBattle(data,g,b,seed,1,'standard',{priorityDiagnostic:{}});
      assert.equal(r.questions,r.correct);
      assert(['win','loss','timeout'].includes(r.outcome));
      result.n++;
      result.wins += Number(r.outcome==='win');
      result.timeouts += Number(r.outcome==='timeout');
      result.questions += r.questions;
    }
    console.log(JSON.stringify(result));
  }
}

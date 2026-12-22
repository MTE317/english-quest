// Two-star deficit with rare +3 weapons/armor and useful affixes.
// Draw each revised enemy in its actual solo formation at a matching party level.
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
const trials = Number(process.env.LATE_GAP_TRIALS ?? 20);
assert(Number.isSafeInteger(trials) && trials > 0);
for (const key of ['36','45']) {
  if (process.env.LATE_KEYS && !process.env.LATE_KEYS.split(',').includes(key)) continue;
  const node = data.worldRoutes.nodes.find(n => n.key === key);
  const star = node.rank;
  const profile = profiles.find(p => p.star === star && p.stage === 1);
  const groups = formations(data,node,48,792);
  const ids = Object.keys(data.balance.late_encounter_updates.find(p => p.star === star && p.revision === 5).profiles);
  for (const id of ids) {
    const rows = [...groups.strong,...groups.midboss].filter(row =>
      row.foes.length === 1 && row.foes[0].monsterId === id && !row.foes[0].eliteId);
    assert.ok(rows.length,id);
    const lv = rows[0].foes[0].lv;
    const {game,snapshot} = fixture(data,{
      ...profile, lv, offset:-2, rarities:[[2,100]], enh:[3], useful:1,
    }, {supplies:'starter-budget'});
    for (const m of snapshot) {
      for (const slot of ['weapon','body','head','arm']) assert.equal(m.gear[slot]?.star,star-2);
    }
    let wins = 0, questions = 0;
    for (let i=0;i<trials;i++) {
      const row = rows[i%rows.length];
      const seed = seedFor('late-gap',key,id,i);
      const enemies = prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:node.id,floor:row.floor});
      assert.equal(enemies[0].gearGapStar,star);
      const g = structuredClone(game);
      const b = createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
      const r = runBattle(data,g,b,seed,1,'standard',{maxQuestions:600});
      assert.equal(r.questions,r.correct);
      assert(['win','loss'].includes(r.outcome));
      wins += Number(r.outcome==='win');
      questions += r.questions;
    }
    console.log('LATE_GAP', JSON.stringify({id,star,lv,trials,wins,questions}));
  }
}

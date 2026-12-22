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

// Optional profile for the post-skill recheck. Preserve the original S1 mode.
const growth = process.env.GEAR_GROWTH ?? 's1';
assert(['s1','earned'].includes(growth));
const earned = growth === 'earned';
const eliteTrials = Number(process.env.GEAR_ELITE_TRIALS ?? 0);
assert(Number.isSafeInteger(eliteTrials) && eliteTrials >= 0);
// Median cumulative AP at the first recorded visit to each level, runs 7201–7203.
const apByLevel = [0,
  20, 56, 92, 128, 176, 308, 644, 890, 956, 1268,
  1340, 1436, 1484, 1592, 1724, 1856, 2036, 2264, 2540, 3152,
  3596, 3656, 3776, 3884, 4004, 4280, 4472, 4628, 4886, 5534,
  5654, 5786, 5930, 6056, 6296, 6530, 6698, 7082, 7514, 7970,
  8240, 8402, 8528, 8642, 8858, 9032, 9236, 9578, 9800, 10280,
  10586, 10694, 10862, 11096, 11294, 11540, 11756, 12008, 12380, 13592,
  13802, 13898, 14018, 14138, 14258, 14384, 14558, 14804, 15026, 15302,
];
const star = Number(process.argv[2]);
const quality = process.argv[3] ?? 'common';
const count = Number(process.argv[4] ?? 60);
assert(Number.isInteger(star) && star>=1 && star<=7);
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
      ...profile, ap:earned ? apByLevel[lv] : profile.ap, lv, offset:gear-star, rarities:[[rare?2:0,100]], enh:[rare?3:0], useful:rare?1:0,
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
// Defaults reproduce the #790 sample. Extra runs can vary formation draws and
// include equal-tier and one-tier-short parties with the same battle seeds.
const salt = Number(process.env.GEAR_GAP_SEED ?? 1221);
const draws = Number(process.env.GEAR_GAP_DRAWS ?? 6);
const gaps = process.env.GEAR_GAPS?.split(',').map(Number)
  ?? (star < 3 ? [0] : Array.from({length:star-2},(_,i)=>i+2));
const roles = process.env.GEAR_GAP_ROLES?.split(',');
assert(Number.isSafeInteger(salt) && Number.isSafeInteger(draws) && draws>0);
assert(gaps.every(gap=>Number.isInteger(gap) && gap>=0 && gap<star));
for (const node of data.worldRoutes.nodes.filter(n=>!n.pending && n.rank===star)) {
  for (const [role,rows] of Object.entries(formations(data,node,draws,salt))) {
    for (const row of rows) {
      const group = earned && row.foes.some(e => e.eliteId) ? 'elite' : role;
      if (!groups.has(group)) groups.set(group,[]);
      groups.get(group).push({site:node.id, ...row});
    }
  }
}
const tier = JOB_ARENA_TIERS.find(t=>t.rank===star);
if (tier) {
  const foes = [makeEnemy(data,tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
  applyEnemyConcepts(rules,foes);
  groups.set('arena',[{site:tier.id,foes}]);
}
assert(groups.has('normal'));
if (roles) assert(roles.every(role=>groups.has(role)));
for (const [role,rows] of groups) {
  const arena = role==='arena';
  if (roles && !roles.includes(role)) continue;
  for (const gap of gaps) {
    const gear = star-gap;
    const result = {star,role,gear,quality,n:0,wins:0,timeouts:0,questions:0};
    if (earned) result.growth = 'earned';
    if (role === 'elite') result.byMonster = {};
    const trials = role === 'elite' && eliteTrials ? eliteTrials : count;
    for (let i=0; i<Math.max(trials,rows.length); i++) {
      const row = rows[i%rows.length];
      const seed = seedFor(earned ? 'equal-gear' : 'gear-gap',salt,star,role,row.site,i);
      const enemies = arena ? structuredClone(row.foes) :
        prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:row.site,floor:row.floor});
      for (const e of enemies) assert.equal(e.gearGapStar,star === 1 ? undefined : star,row.site+' '+e.monsterId);
      const elite = role === 'elite' ? enemies.find(e => e.eliteId).monsterId : null;
      const g = party(Math.max(...enemies.map(e=>e.lv)),gear,arena);
      const b = createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
      const r = runBattle(data,g,b,seed,1,'standard',{priorityDiagnostic:{}});
      assert.equal(r.questions,r.correct);
      assert(['win','loss','timeout'].includes(r.outcome));
      if (elite) {
        const stats = result.byMonster[elite] ??= {n:0,wins:0};
        stats.n++;
        stats.wins += Number(r.outcome==='win');
      }
      result.n++;
      result.wins += Number(r.outcome==='win');
      result.timeouts += Number(r.outcome==='timeout');
      result.questions += r.questions;
    }
    console.log(JSON.stringify(result));
  }
}

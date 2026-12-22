// Node.js: node game/verification/gear-gap/one-star-upgrades.mjs STAR [draws] [minTrials] [salt]
// Matched fights, one JSON row per result. No changes to formulas, rewards or save data.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture, formations, prepareBenchmarkEnemies, profiles, spec} from '../star-winrate/measure.mjs';
import {runBattle, seedFor} from '../difficulty-step5/replay-combat.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle} from '../../js/battle.js';
import {canEquip, equipmentRequiredLevel, gearDef, maxHp, maxMp} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {apByLevel} from './earned-ap.mjs';

const star = Number(process.argv[2]);
const draws = Number(process.argv[3] ?? 12);
const minimum = Number(process.argv[4] ?? 72);
const salt = Number(process.argv[5] ?? 4023);
assert(Number.isInteger(star) && star >= 2 && star <= 7);
assert([draws,minimum,salt].every(Number.isSafeInteger) && draws > 0 && minimum > 0);
const data = liveStats(await loadLiveData());
const rules = activeWorldEnemyCombatRules(data);
spec.jobs = defaultPartySpecs(data).map(m => m.job);
const profile = profiles.find(p => p.star === star && p.stage === 1);
const parties = new Map();
const armor = ['body','head','arm'];
const modes = ['low','weapon','armor','half','same','rare1','rare'];
const triples = [];
for (let i=0;i<4;i++) for (let j=i+1;j<5;j++) for (let k=j+1;k<6;k++) triples.push([i,j,k]);

function party(lv,mode) {
  const key = lv + ':' + mode;
  if (!parties.has(key)) {
    const rare = mode.startsWith('rare');
    const {game} = fixture(data,{
      ...profile, lv, ap:apByLevel[lv], offset:mode === 'same' ? 0 : -1,
      rarities:[[rare ? 2 : 0,100]], enh:[rare ? 5 : 0], useful:mode === 'rare1' ? .5 : Number(rare),
    },{supplies:'starter-budget'});
    parties.set(key,game);
  }
  return structuredClone(parties.get(key));
}

function prepare(lv,mode,team) {
  const game = party(lv,mode);
  const high = ['weapon','armor','half'].includes(mode) ? party(lv,'same') : null;
  for (const [i,m] of game.party.entries()) {
    const updated = mode === 'same' || team?.includes(i);
    const slots = mode === 'weapon' ? ['weapon'] : mode === 'armor' ? armor : [];
    if (team?.includes(i)) m.equip = high.party[i].equip;
    else for (const slot of slots) m.equip[slot] = high.party[i].equip[slot];
    for (const slot of ['weapon',...armor]) {
      const rank = updated || slots.includes(slot) ? star : star-1;
      assert.equal(gearDef(data,m.equip[slot]).star,rank);
    }
    for (const [slot,item] of Object.entries(m.equip)) {
      if (!item) continue;
      assert.equal(item.rarity,mode.startsWith('rare') ? 'rare' : 'common');
      assert.equal(item.enh,mode.startsWith('rare') ? 5 : 0);
      assert(m.lv >= equipmentRequiredLevel(gearDef(data,item),data));
      assert(canEquip(data,m,slot,item).ok);
    }
    assert(equipmentWeight(data,m).ok);
    m.hp = maxHp(data,m);
    m.mp = maxMp(data,m);
  }
  return game;
}

const groups = new Map();
for (const node of data.worldRoutes.nodes.filter(n => !n.pending && n.rank === star)) {
  for (const [role,rows] of Object.entries(formations(data,node,draws,salt))) {
    for (const row of rows) {
      if (row.foes.some(e => e.eliteId)) continue;
      if (!groups.has(role)) groups.set(role,[]);
      groups.get(role).push({...row,site:node.id});
    }
  }
}
for (const [role,rows] of groups) {
  for (let i=0;i<Math.max(rows.length,minimum);i++) {
    const row = rows[i%rows.length];
    const seed = seedFor('equal-gear',salt,star,role,row.site,i);
    const foes = prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:row.site,floor:row.floor});
    const lv = Math.max(...foes.map(e => e.lv));
    assert(foes.every(e => e.gearGapStar === star));
    for (const mode of modes) {
      // 7 is coprime to 20, rotating through all 20 three-member combinations.
      const team = mode === 'half' ? triples[(7*i+star)%triples.length] : null;
      const game = prepare(lv,mode,team);
      const b = createBattle(data,game,{enemies:structuredClone(foes),seed,firstBattle:true,
        canFlee:false,horizonMpBudget:horizonAllowance(data,game) ?? null});
      const r = runBattle(data,game,b,seed,1,'standard',{maxQuestions:800,priorityDiagnostic:{}});
      assert.equal(r.questions,r.correct);
      assert(!r.blocked && ['win','loss'].includes(r.outcome));
      console.log(JSON.stringify({star,role,site:row.site,i,seed,lv,ids:foes.map(e=>e.monsterId).join('+'),
        mode,team:team?.join(''),win:Number(r.outcome==='win'),q:r.questions,round:r.rounds,ko:r.endingKnockouts}));
    }
  }
}

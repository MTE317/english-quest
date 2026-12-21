// Reproduce the two late dungeons from a fixed entry party, retaining actual
// expedition drops, level gains, item use and wipe penalties on repeat visits.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { fixture, profiles, spec } from '../star-winrate/measure.mjs';
import { defaultPartySpecs } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { MemoryStorage, seededRng } from '../../tests/helpers.js';
import { startRun, startNextBattle, afterBattle, flushPendingLoot, returnToTown, continueRun, chooseWorldBounty } from '../../js/dungeon.js';
import { runBattle, seedFor, emptyCost, useInterBattleItems } from '../difficulty-step5/replay-combat.mjs';
import { maxHp, gearDef, canEquip, slotAcceptsGear, equipFromStorage } from '../../js/character.js';
import { recoverTownParty } from '../../js/town-recovery.js';
import { enhanceQuote, enhance, dismantle } from '../../js/workshop.js';
import { availableStones } from '../../js/workshop-materials.js';
import { dropRefreshRole } from '../../js/drop-refresh.js';

const data = await loadLiveData();
spec.jobs = defaultPartySpecs(data).map(m => m.job);
const trials = Number(process.env.LATE_TRIALS ?? 6);
assert(Number.isSafeInteger(trials) && trials > 0);
const first = Number(process.env.LATE_FIRST ?? 0);
assert(Number.isSafeInteger(first) && first >= 0);
const starOf = x => x ? gearDef(data,x).star : 0;
function updateGear(g, rng) {
  for (const slot of ['weapon','body','head','arm','cloak','accessory1','accessory2','offhand']) {
    for (const m of g.party) {
      const current = m.equip[slot];
      const best = g.storage.gear.filter(x => {
        const def = gearDef(data,x);
        return slotAcceptsGear(slot,def) && starOf(x)>starOf(current)
          && (slot !== 'weapon' || def.kind === gearDef(data,current).kind)
          && (slot !== 'offhand' || def.slot === 'shield') && canEquip(data,m,slot,x).ok;
      }).sort((a,b)=>Object.keys(b.affixes??{}).length-Object.keys(a.affixes??{}).length)[0];
      if (best) equipFromStorage(data,g,m,slot,best.uid);
    }
  }
  for (const x of [...g.storage.gear]) if (!x.locked && !x.starterIssued) dismantle(data,g,x);
  for (const m of g.party) {
    for (const x of Object.values(m.equip)) {
      if (!x?.dropRefresh || x.enh >= 3) continue;
      const q = enhanceQuote(data,g,x);
      if (!q?.unlocked || g.gold < 2500+q.price || availableStones(g,q.stone)<q.stone.count ||
        (q.basicMaterials && !q.basicMaterials.options.length)) continue;
      enhance(data,g,x,rng);
    }
  }
  recoverTownParty(data,g);
}
function visit(session, node, seed, current, bank, stats) {
  const {id:dungeonId,key,region} = node;
  startRun(data,session,{dungeonId,worldStoneId:'map_stone_'+region,stoneId:'00',seed,quizState:{asked:0}});
  if (!current) session.updateRun(r => {
    delete r.lateRestVersion;
    r.enemyStatRevisions[node.rank] = 4;
  });
  while (session.run) {
    flushPendingLoot(data,session);
    const r = session.run;
    if (r.state==='cleared') {
      returnToTown(data,session);
      stats.clears++;
      return;
    }
    if (r.state==='return_point') {
      if (bank) {
        stats.banked += r.backpack.gear.length;
        returnToTown(data,session);
        stats.returns++;
        return;
      }
      continueRun(session);
      continue;
    }
    if (r.state==='bounty_choice') {
      chooseWorldBounty(data,session,'challenge',r.bountyEncounter.instanceId);
      continue;
    }
    if (!r.battle) {
      useInterBattleItems(data,session.game,'standard',emptyCost(),maxHp);
      startNextBattle(data,session);
      if (!session.run.battle) continue;
    }
    const b = session.run.battle;
    const role = b.enemies.map(e=>dropRefreshRole(data,e)).sort((a,b)=>order.indexOf(b)-order.indexOf(a))[0];
    const result = runBattle(data,session.game,b,seedFor(key,seed,r.floor),1,'standard',{maxQuestions:600});
    assert.equal(result.correct,result.questions);
    assert.ok(['win','loss'].includes(result.outcome));
    stats.questions+=result.questions;
    stats.battles++;
    const pair = stats[role] ??= [0,0];
    pair[0]+=Number(result.outcome==='win');
    pair[1]++;
    afterBattle(data,session);
  }
}
const order=['normal','strong','midboss','boss','bounty'];
for (const key of ['36','45']) {
  if (process.env.LATE_KEYS && !process.env.LATE_KEYS.split(',').includes(key)) continue;
  const node = data.worldRoutes.nodes.find(n=>n.key===key);
  const star = node.rank;
  const entry = profiles.find(x=>x.star===star && x.stage===1);
  const modes = [['before',0], ['after',0], ['gap',-2], ['enhanced',0],
    ['fullBefore',0], ['full',0], ['fullPlusFiveLevels',0]];
  if (star===7) modes.push(['collect',-1]);
  for (const [mode,offset] of modes) {
    if (process.env.LATE_MODES && !process.env.LATE_MODES.split(',').includes(mode)) continue;
    const stats = {key,mode,first,trials,returns:0,banked:0,battles:0,questions:0,clears:0,slots:0,enhanced:0};
    for (let i=first;i<first+trials;i++) {
      const full = mode.startsWith('full');
      const gear = full || mode === 'enhanced'
        ? {rarities:[[1,50],[2,50]],enh:full ? [5] : [3,5],useful:0.5} : {};
      const lv = star*10 + (mode === 'fullPlusFiveLevels' ? 5 : 0);
      const {game} = fixture(data,{...entry,...gear,lv,offset},{supplies:'starter-budget'});
      if (full) {
        const equipped = game.party.flatMap(m=>Object.values(m.equip)).filter(Boolean);
        assert.ok(equipped.length >= 24 && equipped.every(x => starOf(x)===star && x.enh===5));
      }
      game.worldJourney.stones.push('map_stone_'+node.region);
      game.worldJourney.visited.push(key);
      const session = new GameSession({storage:new MemoryStorage()});
      session.startNew(game);
      const rng = seededRng(i+5100);
      if (mode==='collect') {
        for (let j=0;j<3;j++) {
          visit(session,node,seedFor('gear',key,i,j),true,true,stats);
          updateGear(session.game,rng);
        }
        const worn = session.game.party.flatMap(m => Object.values(m.equip)).filter(x => starOf(x)===star);
        stats.enhanced += worn.filter(x => x.enh>0).length;
        stats.slots += worn.length;
      }
      visit(session,node,seedFor('route',key,i),!['before','fullBefore'].includes(mode),false,stats);
    }
    console.log('LATE_ROUTE',JSON.stringify(stats));
  }
}

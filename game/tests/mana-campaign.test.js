import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MemoryStorage } from './helpers.js';
import { loadGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, afterBattle, chooseWorldBounty, travelWorldExit, returnToTown, flushPendingLoot } from '../js/dungeon.js';
import { worldNode, worldDataForRun, exitChoices } from '../js/world-journey.js';
import { nextTurn, prepareQuizAction, setPending, resolvePending } from '../js/battle.js';
import { chooseAction } from '../../sim/balance.mjs';
import { jobSkills, learnBlock, learnAndEquipSkill } from '../js/growth.js';
import { equipRecommended, equipmentRequiredLevel } from '../js/character.js';
import { availableStones } from '../js/workshop-materials.js';
import { enhanceQuote, enhance, dismantle, canBrew, brew } from '../js/workshop.js';
import { recoverTownParty } from '../js/town-recovery.js';
import { exchangeMana, MANA_RATIO } from '../js/mana.js';
import { manaMaterialId } from '../js/drop-refresh-materials.js';

const count = (g, star) => g.storage.materials[manaMaterialId(star)] ?? 0;

function workshop(data, game, row) {
  for (const member of game.party) {
    for (const skill of jobSkills(data, member.job, member)) {
      if (!learnBlock(data, member, skill)) learnAndEquipSkill(data, member, skill.id);
    }
    equipRecommended(data, game, member);
  }
  for (const gear of [...game.storage.gear]) {
    const def = data.equipment.get(gear.id);
    if (!gear.locked && def?.star > 0 && def.star <= row.star && game.party.some(m => m.lv >= equipmentRequiredLevel(def,data)))
      dismantle(data, game, gear);
  }
  // 低い強化値から順に均等強化。同★のみ、1つの装備は各帰還につき最大1段。
  const equipped = game.party.flatMap(m => row.weaponsOnly ? [m.equip.weapon] : Object.values(m.equip))
    .filter(item => item && data.equipment.get(item.id)?.star === row.star)
    .sort((a,b) => a.enh - b.enh);
  let blocked = false;
  for (const gear of equipped) {
    if (row.weaponsOnly && gear.enh >= 3) continue;
    const q = enhanceQuote(data, game, gear);
    if (!q?.unlocked || game.gold < q.price || availableStones(game, q.stone) < q.stone.count) continue;
    if (q.mana?.missing) { blocked = true; continue; }
    enhance(data, game, gear);
    row.steps[gear.enh] = (row.steps[gear.enh] ?? 0) + 1;
    row.upgrades++;
    row.cost += q.mana?.count ?? 0;
    row.max = Math.max(row.max, gear.enh);
  }
  if (blocked) row.blockedReturns++;
  recoverTownParty(data,game);
}

function play(data, seed, {useIncense, weaponsOnly = false, short = false}) {
  const storage = new MemoryStorage();
  const session = new GameSession({storage});
  assert.ok(session.startNew(createNewGame(data, defaultPartySpecs(data))));
  let carried = 0;
  for (const star of [1,2]) {
    const worldStoneId = star === 1 ? data.worldRoutes.startStone : 'map_stone_2';
    assert.ok(session.game.worldJourney.stones.includes(worldStoneId),worldStoneId);
    const row = {seed, useIncense, weaponsOnly, star, start:count(session.game,star), runs:0, wins:0, wipes:0,
      income:0, cost:0, brew:0, upgrades:0, steps:{}, max:0, blockedReturns:0, converted:0};
    const recipe = data.alchemyRecipes.find(r => r.result === 'reward_gold_' + star);
    assert.equal(row.start,carried);
    const target = star === 1 ? 66 : (short ? 30 : 130);
    while (row.wins < target && row.runs < 40) {
      const i = row.runs++;
      // 最初は草原を周回。★2では水門の遺跡で帰還し、必要Lv前の装備を保管する。
      const route = star === 1 ? (i < 6 ? ['01'] : ['01','08','map_stone_2']) : ['10'];
      let alchemySelection;
      if (useIncense && i % 2 && canBrew(data,session.game,recipe)) {
        const before = count(session.game,star);
        session.transactTown(g => brew(data,g,recipe));
        row.brew += before - count(session.game,star);
        alchemySelection = {rewardId:recipe.result};
      }
      const before = count(session.game,star);
      startRun(data,session,{worldStoneId,stoneId:'00',dungeonId:worldNode(data,route.shift()).id,
        seed:seed + 1009*i + star*100000,quizState:{},alchemySelection});
      while (session.run) {
        if (session.run.state === 'cleared') {
          const to = route.shift();
          const exit = to && exitChoices(data,session.game,session.run).find(x => x.to === to && x.open);
          if (exit) travelWorldExit(data,session,exit.direction,session.run.worldVisit);
          else returnToTown(data,session);
          continue;
        }
        startNextBattle(data,session);
        if (session.run.state === 'bounty_choice')
          chooseWorldBounty(data,session,'skip',session.run.bountyEncounter.instanceId);
        const battle = session.run.battle, world = worldDataForRun(data,session.run);
        while (nextTurn(world,session.game,battle)) {
          const action = chooseAction(world,session.game,battle);
          if (!prepareQuizAction(world,session.game,battle)) continue;
          setPending(battle,action,{wordId:'simulation'});
          resolvePending(world,session.game,battle,true);
        }
        const result = afterBattle(data,session).result;
        if (result === 'win') row.wins++;
        else { assert.equal(result,'lose'); row.wipes++; }
        flushPendingLoot(data,session);
      }
      row.income += count(session.game,star) - before;
      session.transactTown(g => workshop(data,g,row));
    }
    if (star === 1) {
      row.converted = Math.max(0, Math.floor((count(session.game,1)-5)/MANA_RATIO));
      carried = row.converted;
      if (row.converted) session.transactTown(g => exchangeMana(data,g,1,row.converted));
    }
    row.end = count(new GameSession({storage}).game,star);
    row.level = session.game.party[0].lv;
    console.log('MANA_RESULT',JSON.stringify(row));
    assert.equal(row.start+row.income-row.cost-row.brew-row.converted*MANA_RATIO,row.end);
    assert.ok(row.wins > 0);
    if (!short || star === 1) assert.ok(row.upgrades > 0);
    if (star === 1 && weaponsOnly) assert.ok(row.converted > 0);
    const n = level => row.steps[level] ?? 0;
    assert.equal(row.cost,n(1)+2*n(3)+3*n(5)+4*n(7)+5*n(10));
  }
}

test('公開版の新規遠征から戦利品・強化・調合・交換・再読込までの魔素収支', async t => {
  t.mock.method(globalThis,'fetch',async url => {
    try { return new Response(await readFile(new URL(url))); }
    catch (e) { if (e.code === 'ENOENT') return new Response(null,{status:404}); throw e; }
  });
  const data = await loadGameData();
  // 長時間の比較は MANA_FULL=1 node --test game/tests/mana-campaign.test.js で再現。
  const full = process.env.MANA_FULL === '1';
  play(data,317,{useIncense:true, weaponsOnly:true, short:!full});
  if (full) for (const useIncense of [false,true]) play(data,317,{useIncense});
});

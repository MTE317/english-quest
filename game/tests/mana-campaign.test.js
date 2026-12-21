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
import { equipRecommended } from '../js/character.js';
import { availableStones } from '../js/workshop-materials.js';
import { enhanceQuote, enhance, dismantle, canBrew, brew } from '../js/workshop.js';
import { exchangeMana, MANA_RATIO } from '../js/mana.js';
import { manaMaterialId } from '../js/drop-refresh-materials.js';

const count = (g, star) => g.storage.materials[manaMaterialId(star)] ?? 0;

function workshop(data, game, row) {
  for (const member of game.party) {
    for (const skill of jobSkills(data, member.job, member)) {
      if (!learnBlock(data, member, skill)) learnAndEquipSkill(data, member, skill.id);
    }
    equipRecommended(data, game, member, {prioritizeJobSkills:true});
  }
  for (const gear of [...game.storage.gear]) {
    const def = data.equipment.get(gear.id);
    if (!gear.locked && def?.star > 0 && def.star <= row.star) dismantle(data, game, gear);
  }
  // 低い強化値から順に均等強化。同★のみ、1つの装備は各帰還につき最大1段。
  const equipped = game.party.flatMap(m => Object.values(m.equip))
    .filter(item => item && data.equipment.get(item.id)?.star === row.star)
    .sort((a,b) => a.enh - b.enh);
  let blocked = false;
  for (const gear of equipped) {
    const q = enhanceQuote(data, game, gear);
    if (!q?.unlocked || game.gold < q.price || availableStones(game, q.stone) < q.stone.count) continue;
    if (q.mana?.missing) { blocked = true; continue; }
    enhance(data, game, gear);
    row.upgrades++;
    row.cost += q.mana?.count ?? 0;
    row.max = Math.max(row.max, gear.enh);
  }
  if (blocked) row.blockedReturns++;
}

function play(data, seed, useIncense) {
  const storage = new MemoryStorage();
  const session = new GameSession({storage});
  session.startNew(createNewGame(data, defaultPartySpecs(data)));
  for (const star of [1,2]) {
    const worldStoneId = star === 1 ? data.worldRoutes.startStone : 'map_stone_2';
    assert.ok(session.game.worldJourney.stones.includes(worldStoneId),worldStoneId);
    const row = {seed, useIncense, star, start:count(session.game,star), runs:0, wins:0, wipes:0,
      income:0, cost:0, brew:0, upgrades:0, max:0, blockedReturns:0, converted:0};
    const recipe = data.alchemyRecipes.find(r => r.result === 'reward_gold_' + star);
    const target = star === 1 ? 66 : 130;
    while (row.wins < target && row.runs < 40) {
      const i = row.runs++;
      const route = star === 1 ? (i < 3 ? ['01'] : i % 2 ? ['01','08','map_stone_2'] : ['01','02'])
        : (i < 4 ? ['10'] : ['10', i % 2 ? '09' : '16']);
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
      if (row.converted) session.transactTown(g => exchangeMana(data,g,1,row.converted));
    }
    row.end = count(new GameSession({storage}).game,star);
    row.level = session.game.party[0].lv;
    console.log('MANA_RESULT',JSON.stringify(row));
    assert.equal(row.start+row.income-row.cost-row.brew-row.converted*MANA_RATIO,row.end);
    assert.ok(row.wins > 0 && row.upgrades > 0);
  }
}

test('公開版の新規遠征から戦利品・強化・調合・交換・再読込までの魔素収支', async t => {
  t.mock.method(globalThis,'fetch',async url => {
    try { return new Response(await readFile(new URL(url))); }
    catch (e) { if (e.code === 'ENOENT') return new Response(null,{status:404}); throw e; }
  });
  const data = await loadGameData();
  for (const seed of [317,791]) for (const incense of [false,true]) play(data,seed,incense);
});

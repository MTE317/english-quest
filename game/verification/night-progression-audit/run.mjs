// Verifies real public settlement and transaction functions, not combat win rates.
// All inventories, access and battle outcomes below are synthetic boundary fixtures.
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { MemoryStorage } from '../../tests/helpers.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, returnToTown } from '../../js/dungeon.js';
import { adventureContextV4, quoteAdventureEffectsV4 } from '../../js/adventure-effects-v4.js';
import { LOOT_SEARCH_KEY, LOOT_SEARCH_MATERIAL_IDS } from '../../js/loot-search.js';
import { fixedDropStarDistribution, fixedDropDistribution } from '../../js/fixed-equipment-drops.js';
import { magicStoneCatalog } from '../../js/magic-stone-catalog.js';
import { magicStoneRecipeUnlockStar } from '../../js/magic-stone-unlocks.js';
import { magicStoneContext } from '../../js/magic-stone-town.js';
import { quoteMagicStoneCraft, planMagicStoneCommand } from '../../js/magic-stone-transactions.js';
import { MAGIC_STONE_UNIQUE_MATERIALS } from '../../js/magic-stone-unique-data.js';

const data = await loadPublicGameData();
const sites = data.worldRoutes.nodes.filter(site => !site.pending);
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const only = process.argv.find(arg => arg.startsWith('--site='))?.slice('--site='.length);
const skipSettlements = process.argv.includes('--skip-settlements');
if (only) assert.ok(sites.some(site => site.id === only), 'Unknown site');
const report = { distribution: { sites: sites.length, tables: 0, rows: 0 }, materials: 0,
  crafting: { exact: 0, replay: 0, insufficientGold: 0, locked: 0 },
  settlement: { sites: 0, battles: 0, reloads: 0, returns: 0, gear: 0, materials: 0, boostDebits: 0, staleRejected: 0,
    paired: 0 }, failures: [] };

for (const site of sites) {
  for (const { star } of fixedDropStarDistribution(site.rank)) {
    const rows = fixedDropDistribution(data.fixedEquipmentCatalog, site.rank, star, { siteId: site.id });
    assert.ok(rows.length);
    assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-8);
    assert.ok(rows.every(row => row.probability > 0 && data.fixedEquipmentCatalog.get(row.id).star === star));
    report.distribution.tables++;
    report.distribution.rows += rows.length;
  }
}

for (const row of MAGIC_STONE_UNIQUE_MATERIALS) {
  const actual = sites.filter(site => site.habitat?.some(h => h.id === row.enemyId));
  assert.deepEqual(actual.map(site => site.id).sort(), [...row.sites].sort(), row.id);
  assert.equal(Math.min(...actual.map(site => site.rank)), row.minStar, row.id);
  report.materials++;
}

for (const item of magicStoneCatalog.listItems()) {
  for (const qty of [1, 1000]) {
    const game = fresh(), recipe = data.magicStoneRecipesV1.get(item.itemId);
    const star = magicStoneRecipeUnlockStar(recipe);
    game.gold = recipe.gold * qty;
    for (const material of recipe.options[0]) game.storage.materials[material.id] = material.qty * qty;
    game.magicStoneRecipeProgress = { star, pendingFrom: null };
    const cmd = { type: 'craft', itemId: item.itemId, recipeIndex: 0, qty, expectedRevision: 0, requestId: 'test:night-audit' };
    const quote = quoteMagicStoneCraft(game, magicStoneContext(data, game), cmd);
    assert.equal(quote.affordable, true);
    assert.equal(quote.maxCraftable, qty);
    const transaction = { ...cmd, quoteToken: quote.quoteToken };
    const plan = planMagicStoneCommand(game, magicStoneContext(data, game), transaction);
    assert.equal(plan.nextGame.gold, 0);
    assert.deepEqual(plan.nextGame.storage.materials, {});
    assert.equal(plan.nextGame.magicStoneV1.instances.length, qty);
    report.crafting.exact++;
    const replay = planMagicStoneCommand(plan.nextGame, magicStoneContext(data, plan.nextGame), transaction);
    assert.ok(replay.replayed);
    assert.deepEqual(replay.result, plan.result);
    report.crafting.replay++;
    game.gold--;
    assert.equal(quoteMagicStoneCraft(game, magicStoneContext(data, game), cmd).affordable, false);
    report.crafting.insufficientGold++;
    if (star > 1) {
      game.magicStoneRecipeProgress.star--;
      assert.throws(() => quoteMagicStoneCraft(game, magicStoneContext(data, game), cmd), /まだ解放/);
      report.crafting.locked++;
    }
  }
}

function settle(site, boost) {
  const t = report.settlement;
  const game = fresh();
  const storage = new MemoryStorage();
  const stone = data.worldRoutes.stones.find(s => s.region === (site.region ?? 1));
  // Artificially make every site available. This is NOT proof of a natural progression route.
  game.worldJourney.stones = [...new Set([...game.worldJourney.stones, stone.id])];
  game.worldJourney.seen = [...new Set([...game.worldJourney.seen, site.key])];
  game.gold = 1_000_000;
  game.items.return_feather = 2;
  for (const id of LOOT_SEARCH_MATERIAL_IDS.slice(0, 5)) game.storage.materials[id] = 20;
  let session = new GameSession({ storage });
  assert.ok(session.startNew(game));
  normalizeSessionGame(data, session);
  const selection = boost ? [{ key: LOOT_SEARCH_KEY }] : [];
  const quote = quoteAdventureEffectsV4(session.game, adventureContextV4(data, session.game, site.id), selection);
  const seed = site.rank * 1000 + 17;
  startRun(data, session, { worldStoneId: stone.id, dungeonId: site.id, seed, stoneId: '00',
    adventureSelection: selection, adventureQuote: quote });
  t.boostDebits += Object.values(quote.materials).reduce((sum, count) => sum + count, 0);
  const paidState = structuredClone(session.game);
  const encounters = [];
  for (let step = 0; session.run.state !== 'cleared'; step++) {
    assert.ok(step < 30, 'Excessive floor progression');
    startNextBattle(data, session);
    if (session.run.state === 'bounty_choice') chooseWorldBounty(data, session, 'challenge', session.run.bountyEncounter.instanceId);
    const before = structuredClone(session.run.backpack), battle = session.run.battle;
    const ids = battle.enemies.map(enemy => enemy.monsterId);
    encounters.push(ids);
    battle.result = 'win';
    battle.enemies.forEach(enemy => { enemy.hp = 0; });
    const stale = session;
    assert.ok(session.save()); // resolved battle, not yet settled
    session = new GameSession({ storage });
    normalizeSessionGame(data, session);
    assert.equal(session.run.battle.result, 'win');
    assert.deepEqual(session.run.battle.enemies.map(enemy => enemy.monsterId), ids);
    assert.deepEqual(session.run.backpack, before);
    t.reloads++;
    const result = afterBattle(data, session);
    t.battles++;
    t.gear += result.loot.gear.length;
    t.materials += result.loot.materials.reduce((sum, row) => sum + row.count, 0);
    flushPendingLoot(data, session);
    assert.equal(session.run.battle, null);
    assert.equal(stale.store.isCurrent(), false);
    assert.equal(stale.save(), false);
    t.staleRejected++;
  }
  const pack = structuredClone(session.run.backpack), gold = session.game.gold;
  returnToTown(data, session);
  assert.equal(session.run, null);
  assert.equal(session.game.gold, gold);
  assert.equal(session.game.items.return_feather, 2);
  assert.equal(session.game.cleared[site.id], 1);
  for (const gear of pack.gear) assert.ok(session.game.storage.gear.some(item => item.uid === gear.uid));
  for (const [id, count] of Object.entries(pack.materials))
    assert.equal(session.game.storage.materials[id], (paidState.storage.materials[id] ?? 0) + count);
  const uids = [...session.game.storage.gear, ...session.game.party.flatMap(member => Object.values(member.equip ?? {}).filter(Boolean))].map(item => item.uid);
  assert.equal(new Set(uids).size, uids.length);
  const restored = new GameSession({ storage });
  assert.deepEqual(restored.game, session.game);
  t.returns++;
  return { encounters, gold, growth: session.game.party.map(({ lv, xp, ap }) => ({ lv, xp, ap })) };
}

if (!skipSettlements) {
  for (const site of sites.filter(s => !only || s.id === only)) {
    try {
      const plain = settle(site, false), boosted = settle(site, true);
      // Loot Search is a reward-only effect. It must not change the main encounter/XP/gold RNG.
      assert.deepEqual(boosted, plain);
      report.settlement.paired++;
    } catch (error) {
      report.failures.push({ site: site.id, message: error.message });
    }
    report.settlement.sites++;
  }
}

console.log(JSON.stringify(report, null, 2));
if (report.failures.length) process.exitCode = 1;

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { fixedDropStarDistribution, fixedDropDistribution } from '../js/fixed-equipment-drops.js';
import { MAGIC_STONE_UNIQUE_MATERIALS } from '../js/magic-stone-unique-data.js';

const data = await loadPublicGameData();
const sites = data.worldRoutes.nodes.filter(site => !site.pending);

test('全公開地点で現行★抽選の下位・上位候補が実マスターにあり、分布が正規化される', () => {
  for (const site of sites) {
    const star = site.rank;
    const tiers = fixedDropStarDistribution(star);
    assert.ok(Math.abs(tiers.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-8);
    for (const { star: target } of tiers) {
      const rows = fixedDropDistribution(data.fixedEquipmentCatalog, star, target, { siteId: site.id });
      assert.ok(rows.length, site.id);
      assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-8, site.id);
      assert.ok(rows.every(row => row.probability > 0 && data.fixedEquipmentCatalog.get(row.id).star === target), site.id);
    }
  }
});

test('現行魔石固有素材の入手地点・最小★は実際の生息地マスターと一致する', () => {
  for (const row of MAGIC_STONE_UNIQUE_MATERIALS) {
    const actual = sites.filter(site => site.habitat?.some(habitat => habitat.id === row.enemyId));
    assert.ok(actual.length, row.id);
    assert.deepEqual(actual.map(site => site.id).sort(), [...row.sites].sort(), row.id);
    assert.equal(Math.min(...actual.map(site => site.rank)), row.minStar, row.id);
  }
});

import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { MemoryStorage } from './helpers.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, seededRng } from '../js/dungeon.js';
import { adventureContextV4, quoteAdventureEffectsV4 } from '../js/adventure-effects-v4.js';
import { LOOT_SEARCH_KEY, LOOT_SEARCH_MATERIAL_IDS } from '../js/loot-search.js';

test('現行戦利品探索の実全滅では既払い素材を返金せず、拾った素材半分だけ精算。保存失敗時は再試行可能', () => {
  class QuotaStorage extends MemoryStorage {
    fail = false;
    setItem(key, value) {
      if (this.fail && key === SAVE_KEY) throw Error('fixture quota');
      super.setItem(key, value);
    }
  }
  const storage = new QuotaStorage(), session = new GameSession({ storage });
  const game = createNewGame(data, defaultPartySpecs(data));
  game.gold = 50_000;
  for (const id of LOOT_SEARCH_MATERIAL_IDS.slice(0, 5)) game.storage.materials[id] = 20;
  assert.ok(session.startNew(game));
  normalizeSessionGame(data, session);
  const site = 'map1_grassland', selection = [{ key: LOOT_SEARCH_KEY }];
  const quote = quoteAdventureEffectsV4(session.game, adventureContextV4(data, session.game, site), selection);
  startRun(data, session, { dungeonId: site, stoneId: '00', seed: 1017, adventureSelection: selection, adventureQuote: quote });
  const paid = structuredClone(session.game);
  startNextBattle(data, session);
  if (session.run.state === 'bounty_choice') chooseWorldBounty(data, session, 'challenge', session.run.bountyEncounter.instanceId);
  session.run.battle.result = 'win';
  session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
  afterBattle(data, session);
  flushPendingLoot(data, session);
  assert.equal(session.run.state, 'ready');
  const progress = session.game.party.map(({ lv, xp, ap }) => ({ lv, xp, ap }));
  startNextBattle(data, session);
  if (session.run.state === 'bounty_choice') chooseWorldBounty(data, session, 'challenge', session.run.bountyEncounter.instanceId);
  for (const member of session.game.party) member.hp = 0;
  session.run.battle.result = 'lose';
  const pack = session.run.backpack;
  const materials = structuredClone(paid.storage.materials), random = seededRng({ rng: session.run.rng });
  assert.ok(Object.values(pack.materials).some(n => n > 0) || pack.gear.length > 0);
  for (const [id,count] of Object.entries(pack.materials)) {
    const kept = Math.floor(count / 2) + (count % 2 && random() < 0.5 ? 1 : 0);
    if (kept > 0) materials[id] = (materials[id] ?? 0) + kept;
  }
  assert.ok(session.save());
  const before = structuredClone(session.state), persisted = storage.getItem(SAVE_KEY);
  storage.fail = true;
  assert.throws(() => afterBattle(data, session), /保存できなかった/);
  assert.deepEqual(session.state, before);
  assert.equal(storage.getItem(SAVE_KEY), persisted);
  storage.fail = false;
  assert.equal(afterBattle(data, session).wiped, true);
  const next = new GameSession({ storage });
  assert.equal(next.run, null);
  assert.equal(next.game.gold, paid.gold);
  assert.deepEqual(next.game.storage.gear, paid.storage.gear);
  assert.deepEqual(next.game.storage.materials, materials);
  assert.deepEqual(next.game.party.map(({ lv, xp, ap }) => ({ lv, xp, ap })), progress);
});

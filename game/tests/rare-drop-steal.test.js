import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, seededRng } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { stolenItem, stealableIds } from '../js/battle.js';
import { makeEncounter } from '../js/encounter.js';
import { rollBattleLoot } from '../js/loot.js';
import { ensureWorldJourney } from '../js/world-journey.js';

const data = realGameData({ world: true });

test('レア素材は敵3〜5体に1個ほど落ちる（data の値どおり）', () => {
  for (const [id, row] of data.dropTables) assert.ok(row.rareRate >= 0.2 && row.rareRate <= 0.34, `${id}: ${row.rareRate}`);
  const game = createNewGame(data, defaultPartySpecs(data)); ensureWorldJourney(data, game);
  const rng = seededRng(3); let enemies = 0, rares = 0;
  for (const node of data.worldRoutes.nodes) for (let i = 0; i < 400; i++) {
    const foes = makeEncounter(data, node.id, 1, rng, { season: 'spring' });
    enemies += foes.length;
    rares += rollBattleLoot(data, game, node.id, 1, foes, rng).materials
      .filter(({ id }) => data.materials.get(id).kind === 'rare').reduce((a, x) => a + x.count, 0);
  }
  const perRare = enemies / rares;
  assert.ok(perRare >= 3 && perRare <= 5, `レア1個あたり ${perRare.toFixed(2)} 体`);
});

test('盗みに成功すると、data の割合でレア素材を盗む', () => {
  const share = data.balance.loot.steal_rare_share;
  assert.ok(share > 0 && share < 1);
  const monster = [...data.monsters.values()].find(m => m.materialCommon && m.materialRare && data.materials.has(m.materialRare));
  const enemy = { monsterId: monster.id };
  assert.deepEqual(stealableIds(data, enemy), [monster.materialCommon, monster.materialRare]);
  const b = { rng: 12345 }; let rare = 0; const n = 4000;
  for (let i = 0; i < n; i++) {
    const id = stolenItem(data, b, enemy);
    assert.ok(id === monster.materialCommon || id === monster.materialRare);
    if (id === monster.materialRare) rare++;
  }
  assert.ok(Math.abs(rare / n - share) < 0.03, `レア ${(rare / n).toFixed(3)}`);
  // 通常素材を持たない敵からはレア素材を盗む
  const rareOnly = { ...data, monsters: new Map([[monster.id, { ...monster, materialCommon: '' }]]) };
  assert.equal(stolenItem(rareOnly, b, enemy), monster.materialRare);
});

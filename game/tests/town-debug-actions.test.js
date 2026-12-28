import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { maxHp, maxMp, levelCap } from '../js/character.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { applyTownDebugAction, debugMaterialIds } from '../js/town-debug-actions.js';

const data = await loadLiveData();
function setup() {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  assert.equal(session.startNew(createNewGame(data, defaultPartySpecs(data))), true);
  return {session, storage};
}

test('debug levels and AP apply to the whole party and persist without exceeding cap', () => {
  const {session,storage} = setup();
  session.transactTown(g => { g.party[0].lv = levelCap(data)-1; g.party[1].hp=0; });
  const before = session.game.party.map(m => ({lv:m.lv,ap:m.ap}));
  applyTownDebugAction(data,session,'level10');
  applyTownDebugAction(data,session,'level1');
  applyTownDebugAction(data,session,'ap100');
  applyTownDebugAction(data,session,'ap1000');
  const reopened = new GameSession({storage});
  assert.equal(reopened.game.party[1].hp,0);
  normalizeSessionGame(data,reopened);
  reopened.game.party.forEach((m,i) => {
    assert.equal(m.lv,Math.min(levelCap(data), before[i].lv+11));
    assert.equal(m.ap,before[i].ap+1100);
    assert.ok(m.hp<=maxHp(data,m));
    assert.ok(m.mp<=maxMp(data,m));
  });
  assert.equal(reopened.game.party[0].xp,0);
});

test('material grants are additive, current-grade only, and saved', () => {
  const {session,storage} = setup();
  const normal = debugMaterialIds(data,'normal'), rare = debugMaterialIds(data,'rare');
  assert.equal(normal.filter(id=>id.startsWith('mana_star_')).length,12);
  assert.equal(normal.filter(id=>id.startsWith('enhancement_stone_star_')).length,12);
  assert.ok(normal.some(id=>id.startsWith('essence_v2_')));
  assert.ok(normal.every(id=>/^(mana_star_|enhancement_stone_star_|essence_v2_)/.test(id)));
  assert.equal(rare.length,132);
  assert.ok(rare.every(id=>/^(star_luck_|equipment_stone_|imprint_stone_)/.test(id)));
  session.transactTown(g => {g.storage.materials[normal[0]]=7;});
  applyTownDebugAction(data,session,'materials');
  applyTownDebugAction(data,session,'rare');
  applyTownDebugAction(data,session,'rare');
  const reopened = new GameSession({storage});
  normalizeSessionGame(data,reopened);
  for(const id of normal) assert.equal(reopened.game.storage.materials[id],id===normal[0]?107:100);
  for(const id of rare) assert.equal(reopened.game.storage.materials[id],20);
  assert.ok(!Object.hasOwn(reopened.game.storage.materials,'enchant_powder'));
});

test('debug action refuses missing saves, active expeditions and stale writes', () => {
  const empty = new GameSession({storage:new MemoryStorage()});
  assert.throws(()=>applyTownDebugAction(data,empty,'ap100'),/セーブ/);
  const {session,storage} = setup();
  const stale = new GameSession({storage});
  applyTownDebugAction(data,session,'ap100');
  assert.throws(()=>applyTownDebugAction(data,stale,'ap100'),/セーブ/);
  session.enterDungeon({dungeonId:'test'});
  const before = structuredClone(session.state);
  assert.throws(()=>applyTownDebugAction(data,session,'materials'),/冒険中/);
  assert.deepEqual(session.state,before);
});

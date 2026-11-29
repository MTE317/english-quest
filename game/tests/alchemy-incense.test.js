import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { makeEnemy, setPending, resolvePending, allyElementMultiplier, allyStatusChance } from '../js/battle.js';
import { startRun, startNextBattle, afterBattle, useIncense, incenseLines } from '../js/dungeon.js';

const data = realGameData({ world: true });
const session = () => {
  const s = new GameSession({ storage: new MemoryStorage() });
  s.startNew(createNewGame(data, defaultPartySpecs(data)));
  const entry = data.worldRoutes.nodes.find(n => n.id === 'world_a') ? 'world_a' : data.worldRoutes.nodes[0].id;
  s.update(g => { g.gold = 1e6; g.items = { resist_fire_1: 2, sres_dot_1: 1, resist_ice_1: 1, buff_str_1: 1, life_tonic: 1 }; });
  startRun(data, s, { dungeonId: entry, stoneId: '00', quizState: null, seed: 7 });
  return s;
};
const winBattle = (s) => { const b = s.run.battle; b.result = 'win'; for (const e of b.enemies) e.hp = 0; afterBattle(data, s, () => {}); };

test('香は戦闘の外で焚き、3戦のあいだ効く。同じ系統は入れ替わり、違う系統は同時に効く', () => {
  const s = session();
  assert.equal(data.items.get('resist_fire_1').battles, 3);
  useIncense(data, s, 'resist_fire_1');
  useIncense(data, s, 'sres_dot_1');
  assert.deepEqual(incenseLines(data, s.run), ['炎よけの香：残り3戦', '浄血の香：残り3戦']);
  useIncense(data, s, 'resist_ice_1');
  assert.deepEqual(incenseLines(data, s.run), ['氷よけの香：残り3戦', '浄血の香：残り3戦'], '属性よけは入れ替わる');
  assert.equal(s.game.items.resist_ice_1, undefined);
  for (let n = 3; n > 0; n--) {
    startNextBattle(data, s);
    const b = s.run.battle;
    assert.ok(Math.abs(allyElementMultiplier(data, s.game, b, 0, 'ice') - (allyElementMultiplier(data, s.game, { ...b, incenseBuffs: {} }, 0, 'ice') - 0.25)) < 1e-9);
    assert.ok(allyStatusChance(data, s.game, b, 0, 'poison', 1) < allyStatusChance(data, s.game, { ...b, incenseBuffs: {} }, 0, 'poison', 1));
    assert.throws(() => useIncense(data, s, 'resist_fire_1'), /戦闘の外/);
    winBattle(s);
    if (s.run.state === 'loot') s.updateRun(run => { run.pendingLoot = []; run.state = run.afterLoot ?? 'ready'; });
    if (n > 1) assert.deepEqual(incenseLines(data, s.run), [`氷よけの香：残り${n - 1}戦`, `浄血の香：残り${n - 1}戦`]);
  }
  assert.deepEqual(incenseLines(data, s.run), []);
  assert.equal(s.run.incense, undefined);
});

test('香は戦闘中の道具に出ない。能力アップの薬と生命の薬は味方全員に効く', () => {
  const s = session();
  startNextBattle(data, s);
  const b = s.run.battle;
  for (const id of ['buff_str_1', 'life_tonic']) {
    const it = data.items.get(id);
    assert.equal(it.target, 'allies');
    assert.equal(it.turns, 4);
  }
  assert.ok(data.items.get('buff_str_4').turns === 5);
  // 先頭の仲間の手番で力の薬を使う
  b.turn = { side: 'ally', i: 0, bleedProcessed: true };
  setPending(b, { type: 'item', itemId: 'buff_str_1' }, {});
  resolvePending(data, s.game, b, true);
  const living = s.game.party.map((m, i) => i).filter(i => s.game.party[i].hp > 0);
  assert.ok(living.every(i => b.allies[i].buffs.str?.[0] > 0), '全員のSTRが上がる');
  assert.equal(data.items.get('resist_fire_1').turns, null);
});

test('調合の数値：香は3個（Lv2は800G）、薬は2個で安く、まとめ調合が★3までにそろう', () => {
  const g = id => data.alchemyRecipes.find(r => r.id === id);
  assert.deepEqual([g('rc_resist_fire_1').qty, g('rc_resist_fire_1').gold], ['3', 800]);
  assert.deepEqual([g('rc_resist_fire_2').qty, g('rc_resist_fire_2').gold], ['3', 7500]);
  assert.deepEqual([g('rc_buff_str_1').gold, g('rc_buff_str_2').gold, g('rc_buff_str_3').gold, g('rc_buff_str_4').gold], [500, 3000, 13000, 32000]);
  const lv3 = data.alchemyRecipes.filter(r => Number(r.workshop_rank) === 3).map(r => r.result).sort();
  assert.deepEqual(lv3, ['buff_crt_1', 'buff_def_1', 'buff_mag_1', 'buff_res_1', 'buff_spd_1', 'buff_str_1', 'life_tonic']);
  assert.equal(data.alchemyRecipes.filter(r => Number(r.workshop_rank) === 5).length, 12);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { ensureLoadout, equipBlock, equipSkill, unequipSkill, ultimateSkills, usedCapacity, changeJob } from '../js/growth.js';
import { actionOptions, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { equippedSkillIds, isSkillEquipped } from '../js/ui/skill-presentation.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage, readCsv, readJson } from './helpers.js';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, file]) => [key, file.endsWith('.json') ? readJson(file) : readCsv(file).rows]));
raw.warriorSkillRefresh = { ...raw.warriorSkillRefresh, enabled: true };
const data = buildGameData(raw);
const ids = ['warrior', 'knight', 'black_mage', 'white_mage'].map(job => `V2-${job}-U01`);
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const learned = game => { const member = game.party[0]; member.learned = [...ids]; return member; };

test('現行技能の奥義を3つセットでき、通常容量に影響せず4つ目や重複は拒否する', () => {
  const game = fresh(), member = learned(game);
  const before = usedCapacity(data, member);
  ids.slice(0, 3).forEach(id => equipSkill(data, member, id));
  assert.deepEqual(ultimateSkills(data, member).map(skill => skill.id), ids.slice(0, 3));
  assert.deepEqual(equippedSkillIds(member, 'ultimate'), ids.slice(0, 3));
  assert.ok(isSkillEquipped(member, data.skills.get(ids[2])));
  assert.deepEqual(usedCapacity(data, member), before);
  assert.match(equipBlock(data, member, data.skills.get(ids[3])), /3つまで/);
  assert.throws(() => equipSkill(data, member, ids[3]), /3つまで/);
  assert.throws(() => equipSkill(data, member, ids[1]), /つけている/);
  assert.deepEqual(member.loadout.ultimate, ids.slice(0, 3));
  unequipSkill(data, game, member, ids[1]);
  equipSkill(data, member, ids[3]);
  assert.deepEqual(member.loadout.ultimate, [ids[0], ids[2], ids[3]]);
  game.gold = 100000;
  changeJob(data, game, 0, 'knight');
  assert.deepEqual(member.loadout.ultimate, [ids[0], ids[2], ids[3]]);
});

test('旧単一奥義と混在枠を移行し、重複や未習得を除いて3枠を保存・再読込する', () => {
  const game = fresh(), member = learned(game);
  member.loadout = { actions: [ids[0], ids[2], ids[3]], passives: [ids[1]], ultimate: ids[1] };
  ensureLoadout(data, member);
  assert.deepEqual(member.loadout, { actions: [], passives: [], ultimate: [ids[1], ids[0], ids[2]] });
  member.loadout.ultimate = [ids[1], ids[1], 'unknown', ids[0], ids[2], ids[3]];
  normalizeGame(data, game);
  assert.deepEqual(member.loadout.ultimate, [ids[1], ids[0], ids[2]]);
  const storage = new MemoryStorage(), session = new GameSession({ storage });
  assert(session.startNew(game));
  const again = new GameSession({ storage });
  normalizeGame(data, again.game);
  assert.deepEqual(again.game.party[0].loadout.ultimate, [ids[1], ids[0], ids[2]]);
  assert.deepEqual(again.game.party[0].learned, ids);
});

test('3つ目の奥義も戦闘で選べて、同一EXゲージを消費する', () => {
  const game = fresh(), member = learned(game);
  ids.slice(0, 3).forEach(id => equipSkill(data, member, id));
  const enemy = { ...makeEnemy(data, 'slime'), hp: 5000, maxHp: 5000, evasion: 0 };
  const battle = createBattle(data, game, { enemies: [enemy], seed: 41 });
  battle.queue = [{ side: 'ally', i: 0 }];
  nextTurn(data, game, battle);
  const entries = () => actionOptions(data, game, battle, 0).ultimates;
  assert.deepEqual(entries().map(e => e.skill.id), ids.slice(0, 3));
  assert.ok(entries().every(e => /ゲージ/.test(e.reason)));
  member.ultimateGauge = 100;
  assert.ok(entries().every(e => !e.reason && e.gauge === 100));
  setPending(battle, { type: 'skill', skillId: ids[2], element: 'fire', targets: [0] }, null);
  assert.equal(resolvePending(data, game, battle, true).blocked, undefined);
  assert.ok(enemy.hp < enemy.maxHp || battle.enemies[0].hp < enemy.maxHp);
  assert.equal(member.ultimateGauge, 0);
  assert.ok(entries().every(e => /ゲージ/.test(e.reason)));
});

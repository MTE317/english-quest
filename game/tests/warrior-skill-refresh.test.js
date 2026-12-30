import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionOptions, collectBattleHits, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { maxMp } from '../js/character.js';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { capacity, changeJob, equipSkill, jobSkills, learnBlock, learnSkill, upgradeSkill } from '../js/growth.js';
import { GameSession } from '../js/save.js';
import { prerequisiteText } from '../js/ui/skill-presentation.js';
import { MemoryStorage, readCsv, readJson } from './helpers.js';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, file]) => [key,
  file.endsWith('.json') ? readJson(file) : readCsv(file).rows,
]));
const released = buildGameData(raw);
const preview = buildGameData({ ...raw, warriorSkillRefresh: { ...raw.warriorSkillRefresh, enabled: true } });
const id = suffix => `V2-warrior-${suffix}`;
const newGame = data => createNewGame(data, defaultPartySpecs(data));
const warrior = game => game.party.find(member => member.job === 'warrior');

function battleFor(data, game, count) {
  const enemies = Array.from({ length: count }, () => ({ ...makeEnemy(data, 'slime'), hp: 5000, maxHp: 5000, evasion: 0 }));
  const battle = createBattle(data, game, { enemies, seed: 41 });
  const actor = game.party.indexOf(warrior(game));
  battle.queue = [{ side: 'ally', i: actor }];
  assert.deepEqual(nextTurn(data, game, battle), { side: 'ally', i: actor });
  return { battle, actor };
}

test('the playtest catalog and common capacity are selected only for new playtest saves', () => {
  const existing = newGame(released);
  const previous = warrior(existing);
  previous.ap = 100;
  learnSkill(released, previous, 'warrior_A01');
  equipSkill(released, previous, 'warrior_A01');
  const before = structuredClone(existing);
  normalizeGame(preview, existing);
  assert.deepEqual(existing, before);
  assert.equal(released.skills.has(id('A01')), false);
  assert.equal(battleFor(preview, existing, 1).battle.combatFormula, undefined);
  assert.equal(learnBlock(preview, previous, preview.skills.get(id('A01'))), 'そのスキルはない');

  const game = newGame(preview);
  const member = warrior(game);
  assert.deepEqual(jobSkills(preview, 'warrior', member).map(skill => skill.id).sort(), [...raw.warriorSkillRefresh.skills.map(skill => skill.id), id('A92')].sort());
  assert.deepEqual(capacity(preview, member), { actions: 15, passives: 15 });
  assert.equal(learnBlock(preview, member, preview.skills.get('warrior_A01')), 'そのスキルはない');
  assert.throws(() => normalizeGame(released, game), /刷新技能の試遊設定/);
});

test('the current save entry points resume a selected Whirlwind target and spend MP exactly once', () => {
  const game = newGame(preview);
  const member = warrior(game);
  member.ap = preview.skills.get(id('A02')).apToLearn;
  learnSkill(preview, member, id('A02'));
  equipSkill(preview, member, id('A02'));
  const { battle, actor } = battleFor(preview, game, 5);
  assert.equal(battle.combatFormula.equipmentElements, 'C50');
  assert.equal(actionOptions(preview, game, battle, actor).skills[0].reason, '');
  const mp = member.mp;
  for (const targets of [[0, 0], [0, 1, 2, 3, 4], [5]]) {
    setPending(battle, { type: 'skill', skillId: id('A02'), targets }, null);
    assert.match(resolvePending(preview, game, battle, true).blocked, /最大4体/);
    assert.equal(member.mp, mp);
  }
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  assert(session.startNew(game));
  session.enterDungeon({ dungeonId: 'map1_grassland', stoneId: '00' });
  setPending(battle, { type: 'skill', skillId: id('A02'), targets: [3] }, { answerIndex: 0 });
  session.setBattle(battle);
  const reloaded = new GameSession({ storage });
  normalizeGame(preview, reloaded.game, reloaded.run);
  const copy = reloaded.run.battle;
  const hits = collectBattleHits(copy, () => resolvePending(preview, reloaded.game, copy, true));
  assert.deepEqual(hits.map(hit => hit.target.i), [3]);
  assert.equal(reloaded.game.party[actor].mp, mp - 12);
  assert.equal(copy.pending, null);
});

test('ordinary AP purchases train the warrior ultimate and it remains equipped after a job change', () => {
  const game = newGame(preview);
  const member = warrior(game);
  const actor = game.party.indexOf(member);
  const ultimate = preview.skills.get(id('U01'));
  member.ap = 240;
  for (const suffix of ['A01', 'A03', 'P03']) learnSkill(preview, member, id(suffix));
  assert.match(learnBlock(preview, member, ultimate), /AP 40\/80/);
  for (let level = 1; level < 3; level++) upgradeSkill(preview, member, id('A01'));
  assert.match(prerequisiteText(preview, member, ultimate), /AP 90\/80/);
  assert.equal(learnBlock(preview, member, ultimate), '');
  learnSkill(preview, member, ultimate.id);
  assert.equal(member.ap, 0);
  equipSkill(preview, member, ultimate.id);
  game.gold = 100000;
  changeJob(preview, game, actor, 'knight');
  assert.deepEqual(member.loadout.ultimate, [ultimate.id]);
  member.ultimateGauge = 100;
  member.mp = maxMp(preview, member);
  const enemies = Array.from({ length: 2 }, () => ({ ...makeEnemy(preview, 'slime'), hp: 5000, maxHp: 5000, evasion: 0 }));
  const battle = createBattle(preview, game, { enemies, seed: 41 });
  battle.queue = [{ side: 'ally', i: actor }];
  nextTurn(preview, game, battle);
  assert.equal(actionOptions(preview, game, battle, actor).ultimate?.reason, '');
  const mp = member.mp;
  setPending(battle, { type: 'skill', skillId: ultimate.id, targets: [0] }, null);
  const hits = collectBattleHits(battle, () => resolvePending(preview, game, battle, true));
  assert.deepEqual(hits.map(hit => hit.target.i), [0, 1]);
  assert.equal(member.ultimateGauge, 0);
  assert.equal(member.mp, mp);
});

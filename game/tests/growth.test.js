import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewGame, normalizeGame } from '../js/game-state.js';
import {
  learnBlock, learnSkill, isLearned, jobSkills, ensureLoadout, equipBlock, equipSkill,
  unequipSkill, capacity, usedCapacity, actionSkills, learnCommon, commonBlock,
  memberMods, parseBonusText, isJobMastered,
  changeJob, availableJobs, ultimateSkills,
} from '../js/growth.js';
import { computeStats, maxHp, canEquip, makeGear, equipFromStorage, gainXp, weaponPower } from '../js/character.js';
import { realGameData } from './helpers.js';

// These historical fee/skill tests use the prior rules; new fees are covered by job-and-weapon-materials.
const data = realGameData();
data.balance = {...data.balance,job_change:{...data.balance.job_change,gold_unlock:{...data.balance.job_change.gold_unlock,active:false}}};
const party = ['warrior', 'knight', 'black_mage', 'white_mage', 'thief', 'bard'].map((job) => ({ name: job, job, icon: 'x' }));
const fresh = () => createNewGame(data, party);

test('新規開始では入口技能も未修得で、通常枠・奥義枠は空', () => {
  const member = fresh().party[0];
  assert.ok(jobSkills(data, 'warrior').every((skill) => !isLearned(member, skill) && skill.apToLearn > 0));
  assert.deepEqual(actionSkills(data, member), []);
  assert.equal(ultimateSkills(data, member).length, 0);
});

test('旧形式の混在枠を通常・パッシブ・奥義の枠へ分離し重複を取り除く', () => {
  const member = fresh().party[0];
  const active = data.skills.get('warrior_A01');
  const passive = data.skills.get('warrior_P02');
  const ultimate = data.skills.get('warrior_U01');
  member.learned = [active.id, passive.id, ultimate.id];
  member.loadout = { actions: [passive.id, active.id, ultimate.id], passives: [active.id, passive.id, ultimate.id] };
  ensureLoadout(data, member);
  assert.deepEqual(member.loadout, { actions: [active.id], passives: [passive.id], ultimate: [ultimate.id] });
});

test('同じ職業の仲間でも修得・装着状態を共有せず、修得だけで装着しない', () => {
  const game = createNewGame(data, Array.from({ length: 6 }, (_, i) => ({ name: String(i), job: 'warrior', icon: 'x' })));
  const [first, second] = game.party;
  const passive = data.skills.get('warrior_P02');
  first.ap = passive.apToLearn;
  learnSkill(data, first, passive.id);
  assert.equal(first.ap, 0);
  assert.ok(isLearned(first, passive));
  assert.ok(!isLearned(second, passive));
  assert.ok(!first.loadout.passives.includes(passive.id));
  equipSkill(data, first, passive.id);
  assert.ok(first.loadout.passives.includes(passive.id));
  assert.ok(!second.loadout.passives.includes(passive.id));
});

test('AP不足と前提Lvを区別し、装備したパッシブだけ能力値へ反映する', () => {
  const member = fresh().party[0];
  const passive = data.skills.get('warrior_P02');
  member.ap = 0;
  assert.match(learnBlock(data, member, passive), /AP/);
  member.ap = passive.apToLearn + 3;
  const before = computeStats(data, member).str;
  learnSkill(data, member, passive.id);
  assert.equal(member.ap, 3);
  assert.equal(computeStats(data, member).str, before);
  equipSkill(data, member, passive.id);
  assert.ok(computeStats(data, member).str > before);
  assert.match(learnBlock(data, member, data.skills.get('warrior_A02')), /Lv2/);
});

test('覚えた他職技能と奥義を持ち出せ、通常容量と奥義枠は別に管理する', () => {
  const game = fresh(), member = game.party[0];
  const fire = data.skills.get('black_mage_A01');
  assert.equal(equipBlock(data, member, fire), '覚えていない');
  member.visitedJobs.push('black_mage');
  member.ap = fire.apToLearn;
  learnSkill(data, member, fire.id);
  equipSkill(data, member, fire.id);
  assert.ok(actionSkills(data, member).some((skill) => skill.id === fire.id));
  const ultimate = data.skills.get('black_mage_U01');
  member.learned.push(ultimate.id);
  const used = usedCapacity(data, member);
  equipSkill(data, member, ultimate.id);
  assert.equal(ultimateSkills(data, member)[0].id, ultimate.id);
  assert.deepEqual(usedCapacity(data, member), used);
  unequipSkill(data, game, member, fire.id);
  assert.deepEqual(actionSkills(data, member), []);
  assert.ok(usedCapacity(data, member).actions <= capacity(data, member).actions);
});

test('共通ツリーはレベルと共通APを使い、強化と容量を増やす', () => {
  const member = fresh().party[0];
  const node = data.commonTree.find((entry) => entry.id === 'vit1');
  assert.match(commonBlock(data, member, node), /Lv/);
  gainXp(data, member, 1e6);
  member.ap = 100;
  const hp = maxHp(data, member);
  const cap = capacity(data, member);
  learnCommon(data, member, 'vit1');
  assert.equal(maxHp(data, member), Math.round(hp * 1.05));
  learnCommon(data, member, 'cap1');
  assert.equal(capacity(data, member).actions, cap.actions + 1);
  assert.deepEqual(parseBonusText('戦闘が終わったときMP最大の10%回復'), { mp_regen: 0.1 });
  assert.deepEqual(parseBonusText('STRとMAG+2%'), { str: 0.02, mag: 0.02 });
  assert.deepEqual(parseBonusText('会心率+2%'), { crt: 0.02 });
});

test('全技能修得はマスター判定になるが、枠外の常時能力報酬は発生しない', () => {
  const member = fresh().party[0];
  const before = computeStats(data, member).str;
  member.learned = jobSkills(data, 'warrior').map((skill) => skill.id);
  assert.ok(isJobMastered(data, member, 'warrior'));
  assert.equal(memberMods(data, member).str ?? 0, 0);
  assert.equal(computeStats(data, member).str, before);
});

test('武器熟練度は装備条件にせず、旧討伐数があっても威力に影響しない', () => {
  const game = fresh();
  const member = game.party[0];
  member.lv = 110; // Synthetic late-game fixture; verify mastery is not a second condition.
  const top = makeGear(game, 'sword_t24');
  assert.equal(member.mastery, undefined);
  assert.equal(canEquip(data, member, 'weapon', top).ok, true);
  game.storage.gear.push(top);
  equipFromStorage(data, game, member, 'weapon', top.uid);
  const before = weaponPower(data, member, member.equip.weapon);
  for (const kills of [30, 60, 300, 99999]) {
    member.mastery = { sword: kills };
    assert.equal(weaponPower(data, member, member.equip.weapon), before);
  }
});

test('初回の転職料は仲間ごとに基本職1,600 Gで再転職は無料。武器を保持し準備中の伝説職は選べない', () => {
  const game = fresh();
  const member = game.party[0];
  member.equip.weapon = makeGear(game, 'sword_t1');
  const gold = game.gold;
  changeJob(data, game, 0, 'black_mage');
  assert.equal(member.job, 'black_mage');
  assert.equal(member.equip.weapon.id, 'sword_t1');
  assert.equal(game.gold, gold - 1600);
  changeJob(data, game, 0, 'warrior');
  changeJob(data, game, 0, 'black_mage');
  assert.equal(game.gold, gold - 1600);
  game.gold = 1599;
  const before = structuredClone(game);
  assert.throws(() => changeJob(data, game, 1, 'black_mage'), /ゴールドが足りません/);
  assert.deepEqual(game, before);
  game.gold = 1600;
  changeJob(data, game, 1, 'black_mage');
  assert.equal(game.gold, 0);
  assert.deepEqual(member.learned, []);
  game.unlockedJobs = [];
  assert.ok(!availableJobs(data, game).some(job=>job.id==='sage'));
  assert.throws(() => changeJob(data, game, 0, 'sage'), /選べない/);
  game.facilities.temple=7;
  assert.ok(!availableJobs(data,game).some(job=>job.id==='sage'));
  game.unlockedJobs.push('sage');
  assert.ok(availableJobs(data,game).some(job=>job.id==='sage'));
});

test('初回転職の価格は現在ランクでなく解放ランクで固定し、旧セーブの経験職は再転職無料', () => {
  const game = fresh();
  game.rank = 'S';
  game.facilities.temple = 7;
  game.gold = 7800;
  assert.equal(changeJob(data, game, 0, 'dark_knight'), 7800);
  assert.equal(game.gold, 0);
  assert.equal(changeJob(data, game, 0, 'warrior'), 0);
  const loaded = normalizeGame(data, JSON.parse(JSON.stringify(game)));
  assert.equal(changeJob(data, loaded, 0, 'dark_knight'), 0);
  assert.equal(loaded.gold, 0);
  assert.throws(() => changeJob(data, game, 1, 'paladin'), /ゴールドが足りません/);
  game.gold = 3600;
  assert.equal(changeJob(data, game, 1, 'paladin'), 3600);
  assert.equal(game.gold, 0);
});

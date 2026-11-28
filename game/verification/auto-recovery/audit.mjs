// おまかせ回復の無限ループ・抜け道の検査。
//   node game/verification/auto-recovery/audit.mjs --parties=300
// 1. 全50職の全アクティブ技能（最大レベル・同職の受動技能つき）を戦闘と同じ処理で1回使い、
//    パーティー全体のMPが増える技能（MPを生む＝回復との往復で無限ループになり得る）を洗い出す。
// 2. ランダムな仲間・状態異常・HP/MP・道具でおまかせ回復を実行し、上限に達せず止まること、
//    不足が増えないこと、品物の減り方・お金・奥義ゲージ・図鑑・倉庫に抜け道がないことを確かめる。
import assert from 'node:assert/strict';
import { realGameData, seededRng } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp, maxMp, makeGear } from '../../js/character.js';
import { skillMaxLevel } from '../../js/growth.js';
import { createBattle, makeEnemy, setPending, resolvePending, targetKind } from '../../js/battle.js';
import { FIELD_ITEM_EFFECTS } from '../../js/dungeon.js';
import { autoRecover, fieldSkillEntries, recoverySkills, recoveryNeed, AUTO_RECOVERY_MAX_STEPS } from '../../js/auto-recovery.js';

const args = new Map(process.argv.slice(2).map(arg => { const [k, v = 'true'] = arg.replace(/^--/, '').split('='); return [k, v]; }));
const parties = Number(args.get('parties') ?? 200);
const data = realGameData();
const jobs = data.jobs.map(job => job.id).filter(id => [...data.skills.values()].some(s => s.job === id));
const weapons = [...data.equipment.values()].filter(x => x.slot === 'weapon' && !x.unique);
const pick = (rng, list) => list[Math.floor(rng() * list.length)];

function learnJob(member, job) {
  member.job = job;
  member.loadout = { actions: [], passives: [], ultimate: null };
  member.skillLevels = {};
  for (const skill of data.skills.values()) {
    if (skill.job !== job) continue;
    member.learned = [...new Set([...(member.learned ?? []), skill.id])];
    member.skillLevels[skill.id] = skillMaxLevel(skill);
    if (skill.isFinal) member.loadout.ultimate = skill.id;
    else member.loadout[skill.kind === 'passive' ? 'passives' : 'actions'].push(skill.id);
  }
}

function setupParty(job) {
  const game = createNewGame(data, defaultPartySpecs(data));
  game.facilities = { ...(game.facilities ?? {}), temple: 10 };
  learnJob(game.party[0], job);
  const wanted = [...data.skills.values()].filter(s => s.job === job).flatMap(s => s.effect.weapons ?? []);
  const weapon = weapons.find(w => wanted.includes(w.kind)) ?? weapons[0];
  game.party[0].equip.weapon = makeGear(game, weapon.id);
  for (const m of game.party) { m.lv = 40; m.hp = Math.round(maxHp(data, m) / 2); m.mp = Math.round(maxMp(data, m) / 2); m.ultimateGauge = 100; }
  game.party[5].hp = 0;
  game.party[1].persist = ['poison']; game.party[1].persistState = { poison: { turns: 3, n: 1 } };
  return game;
}

// ---------------- 1. MPを生む技能 ----------------
const mpPositive = [];
const fieldUsable = new Set();
const recovering = new Set();
for (const job of jobs) {
  const base = setupParty(job);
  // 装備枠に収まるよう、アクティブ技能は1つずつ装備して調べる。
  for (const skill of data.skills.values()) {
    if (skill.job !== job || skill.kind === 'passive' || skill.isFinal) continue;
    const single = structuredClone(base);
    single.party[0].loadout.actions = [skill.id];
    for (const entry of fieldSkillEntries(data, single, 0)) fieldUsable.add(entry.skill.id);
    for (const entry of recoverySkills(data, single)) if (entry.caster === 0) recovering.add(`${entry.skill.id}(${entry.skill.name}:${Object.keys(entry.effects).filter(k => entry.effects[k]).join('/')})`);
  }
  for (const skill of data.skills.values()) {
    if (skill.job !== job || skill.kind === 'passive') continue;
    const game = structuredClone(base);
    const b = createBattle(data, game, { enemies: [Object.assign(makeEnemy(data, [...data.monsters.keys()][0], { lv: 1 }), { hp: 1e9, maxHp: 1e9, spd: 0 })], seed: 3 });
    b.round = 1; b.turn = { side: 'ally', i: 0, bleedProcessed: true };
    const kind = targetKind(data, { type: 'skill', skillId: skill.id }, game.party[0]);
    const action = { type: 'skill', skillId: skill.id, target: kind === 'enemy' ? 0 : kind === 'ally' ? 1 : kind === 'ko_ally' ? 5 : null,
      ...(kind === 'ko_allies' ? { targets: [5] } : {}), ...(skill.effect.rules?.choose_mode || skill.effect.rules?.choose_element ? { element: (skill.effect.rules.choose_mode ?? skill.effect.rules.choose_element)[0] } : {}) };
    const before = game.party.reduce((sum, m) => sum + m.mp, 0);
    try { setPending(b, action, {}); resolvePending(data, game, b, true); } catch { continue; }
    const after = game.party.reduce((sum, m) => sum + m.mp, 0);
    if (after > before) mpPositive.push({ id: skill.id, name: skill.name, gain: after - before, fieldUsable: fieldUsable.has(skill.id) });
  }
}
console.log('1回でパーティー全体のMPが増える技能（戦闘中）:');
for (const row of mpPositive) console.log(`  ${row.id} ${row.name} +${row.gain} ${row.fieldUsable ? '← おまかせ回復で使う候補' : '（おまかせ回復では使わない）'}`);
console.log(`MPだけで使える味方向けの技能: ${fieldUsable.size}件。うち回復・治療・蘇生が起きておまかせ回復で使う技能: ${recovering.size}件`);
console.log('  ' + [...recovering].join(' '));

// ---------------- 2. ランダムな状態でのおまかせ回復 ----------------
const statuses = [...data.statusEffects.keys()].filter(id => !['stun', 'taunt'].includes(id));
const fieldItems = [...data.items.values()].filter(it => FIELD_ITEM_EFFECTS.includes(it.effect));
let maxSteps = 0; let totalMs = 0; let slowest = 0;
const failures = [];
for (let n = 0; n < parties; n++) {
  const rng = seededRng(4000 + n);
  const game = createNewGame(data, defaultPartySpecs(data));
  game.facilities = { ...(game.facilities ?? {}), temple: 10 };
  for (const member of game.party) {
    learnJob(member, pick(rng, jobs));
    member.lv = 1 + Math.floor(rng() * 99);
    const wanted = [...data.skills.values()].filter(s => s.job === member.job).flatMap(s => s.effect.weapons ?? []);
    const weapon = rng() < 0.8 ? weapons.find(w => wanted.includes(w.kind)) ?? pick(rng, weapons) : null;
    if (weapon) member.equip.weapon = makeGear(game, weapon.id);
    member.hp = rng() < 0.15 ? 0 : Math.max(1, Math.round(maxHp(data, member) * rng()));
    member.mp = Math.round(maxMp(data, member) * rng());
    member.ultimateGauge = Math.floor(rng() * 101);
    member.persist = statuses.filter(() => rng() < 0.08);
    member.persistState = Object.fromEntries(member.persist.map(id => [id, { turns: 3, n: 1 }]));
  }
  game.items = Object.fromEntries(fieldItems.filter(() => rng() < 0.5).map(it => [it.id, 1 + Math.floor(rng() * 6)]));
  game.gold = 1234;
  game.storage = { gear: [makeGear(game, weapons[0].id)], materials: { m: 1 } };
  const before = structuredClone(game);
  const needBefore = recoveryNeed(data, game);
  const t = performance.now();
  let report;
  try { report = autoRecover(data, game); }
  catch (error) { failures.push(`#${n}: 例外 ${error.message}`); continue; }
  const ms = performance.now() - t;
  totalMs += ms; slowest = Math.max(slowest, ms); maxSteps = Math.max(maxSteps, report.steps.length);
  try {
    assert.equal(report.capped, false, '回数の上限に達した（終わらない可能性）');
    assert.ok(report.steps.length < AUTO_RECOVERY_MAX_STEPS);
    const needAfter = recoveryNeed(data, game);
    assert.ok(needAfter.ko <= needBefore.ko, '倒れた人数が増えた');
    assert.ok(needAfter.statuses <= needBefore.statuses, '状態異常が増えた');
    assert.equal(game.gold, before.gold, 'お金が変わった');
    assert.deepEqual(game.storage, before.storage, '倉庫が変わった');
    assert.deepEqual(game.catalog ?? null, before.catalog ?? null, '図鑑が変わった');
    let itemUses = 0;
    for (const [id, count] of Object.entries(before.items)) {
      const left = game.items[id] ?? 0;
      assert.ok(left <= count, `${id} が増えた`);
      itemUses += count - left;
    }
    for (const id of Object.keys(game.items)) assert.ok(id in before.items, `${id} が新しく増えた`);
    assert.equal(itemUses, report.steps.filter(s => s.type === 'item').length, '道具の使用回数と減った数が合わない');
    game.party.forEach((m, i) => {
      assert.equal(m.ultimateGauge, before.party[i].ultimateGauge, '奥義ゲージが変わった');
      assert.ok(m.hp <= maxHp(data, m) && m.mp <= maxMp(data, m), 'HP/MPが最大を超えた');
      assert.ok(m.mp >= 0, 'MPが負になった');
      for (const id of m.persist ?? []) assert.ok(before.party[i].persist.includes(id), `新しい状態異常 ${id}`);
    });
    // 同じ状態でもう一度実行しても、すでにできることは残っていない（同じ結果で止まる）
    const again = autoRecover(data, game);
    assert.equal(again.steps.length, 0, `2回目でも ${again.steps.length} 回使った: ${again.steps.map(s => s.text).join(' / ')}`);
  } catch (error) {
    failures.push(`#${n}: ${error.message}`);
  }
}
console.log(`\nランダムな状態 ${parties}件：最大 ${maxSteps}回で終了、平均 ${(totalMs / parties).toFixed(1)}ms・最大 ${slowest.toFixed(0)}ms、失敗 ${failures.length}件`);
for (const f of failures.slice(0, 15)) console.log('  ' + f);
if (failures.length) process.exitCode = 1;

import {grantFixtureArenaJobs} from '../verification/job-arena/fixtures.mjs';
import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear, equipRecommended, canEquip, SLOTS, computeStats, equipmentAttackPreview } from '../js/character.js';
import { changeJob, learnAndEquipSkill, skillWeaponBlock } from '../js/growth.js';
import { equipmentStatChanges } from '../js/equipment-picker-model.js';
import { equipmentWeight } from '../js/equipment-weight.js';
import { JOB_ARENA_TIERS } from '../js/arena-jobs.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { realGameData } from './helpers.js';

const data = realGameData();
function setup(job = 'warrior') {
  const game = createNewGame(data, defaultPartySpecs(data));
  const member = game.party[0];
  member.job = job;
  member.equip = Object.fromEntries(SLOTS.map(slot => [slot, null]));
  member.loadout = { actions: [], passives: [], ultimate: null };
  game.storage.gear = [];
  const add = (id, opts) => { const gear = makeGear(game, id, opts); game.storage.gear.push(gear); return gear; };
  return { game, member, add };
}

test('魔法職は高い★の物理武器より術装備を選ぶ', () => {
  const { game, member, add } = setup('black_mage');
  add('gun_t3');
  const tome = add('tome_t1');
  equipRecommended(data, game, member);
  assert.equal(member.equip.weapon.uid, tome.uid);
});

test('適性込みの性能で防具を選ぶ', () => {
  const { game, member, add } = setup('black_mage');
  add('heavy_body_t1');
  const light = add('light_body_t1');
  equipRecommended(data, game, member);
  assert.equal(member.equip.body.uid, light.uid);
});

test('低い★でも強化後の実性能が勝れば選ぶ', () => {
  const { game, member, add } = setup();
  member.lv = 10;
  const enhanced = add('sword_t3', { enh: 10 });
  add('sword_t4');
  equipRecommended(data, game, member);
  assert.equal(member.equip.weapon.uid, enhanced.uid);
});

test('セット済み武器限定スキルを使用不能にしない', () => {
  const { game, member, add } = setup('hunter');
  const bow = makeGear(game, 'bow_t1');
  member.equip.weapon = bow;
  const skill = [...data.skills.values()].find(s => s.effect?.weapons?.length === 1 && s.effect.weapons[0] === 'bow');
  assert.ok(skill);
  member.learned = [skill.id];
  member.loadout.actions = [skill.id];
  add('gun_t3', { enh: 100 });
  equipRecommended(data, game, member);
  assert.equal(member.equip.weapon.uid, bow.uid);
});

test('転職後に現職スキルを優先すると所持済みの対応武器を選べる', async () => {
  const live = await loadLiveData();
  const specs = defaultPartySpecs(live);
  specs[0].job = 'thief';
  const game = createNewGame(live, specs);
  const member = game.party[0];
  game.gold = 30000;
  member.ap = 100;
  const thief = live.skills.get('V2-thief-A04');
  const bounty = live.skills.get('V2-bounty_hunter-A02');
  learnAndEquipSkill(live, member, thief.id);
  for (const tier of JOB_ARENA_TIERS) {
    grantFixtureArenaJobs(live, game, tier.id);
    if (tier.jobs.includes('bounty_hunter')) break;
  }
  supplyJobMaterials(live, game, 0, 'bounty_hunter');
  changeJob(live, game, 0, 'bounty_hunter');
  learnAndEquipSkill(live, member, bounty.id);
  const dagger = member.equip.weapon;
  const gun = makeGear(game, 'dr1_aim_gun', { enh: 2, rarity: 'epic' });
  game.storage.gear.push(gun);
  const loadout = structuredClone(member.loadout);
  assert.equal(skillWeaponBlock(live, member, thief), '');
  assert.equal(skillWeaponBlock(live, member, bounty), '');

  const standard = structuredClone(game);
  equipRecommended(live, standard, standard.party[0]);
  assert.equal(standard.party[0].equip.weapon.uid, gun.uid);

  member.equipmentLocks = { weapon: true };
  assert.equal(equipRecommended(live, game, member, { prioritizeJobSkills: true }), 0);
  assert.equal(member.equip.weapon.uid, dagger.uid);
  member.equipmentLocks = {};
  const beforeRecommendation = structuredClone(member);

  assert.ok(equipRecommended(live, game, member, { prioritizeJobSkills: true }) > 0);
  assert.equal(member.equip.weapon.uid, gun.uid);
  assert.equal(skillWeaponBlock(live, member, bounty), '');
  assert.equal(skillWeaponBlock(live, member, thief), '');
  assert.deepEqual(member.loadout, loadout);
  assert.equal(equipmentWeight(live, member).ok, true);
  assert.ok(game.storage.gear.some(gear => gear.uid === dagger.uid));
  assert.ok(!game.storage.gear.some(gear => gear.uid === gun.uid));
  // 全枠の比較は、実際におすすめ装備を適用した仲間の能力値と一致する。
  const beforeStats = computeStats(live, structuredClone(beforeRecommendation));
  const afterStats = computeStats(live, structuredClone(member));
  const beforeAttack = equipmentAttackPreview(live, structuredClone(beforeRecommendation), beforeStats);
  const afterAttack = equipmentAttackPreview(live, structuredClone(member), afterStats);
  const rows = equipmentStatChanges(live, structuredClone(beforeRecommendation), structuredClone(member), { roundAttack: true });
  assert.ok(rows.length > 0);
  for (const row of rows) {
    const displayed = (stats, attack) => row.unit === '%' ? Math.round(stats[row.id] * 1000) / 10
      : Object.hasOwn(attack, row.id) ? Math.round(attack[row.id]) : Math.round(stats[row.id] * 100) / 100;
    assert.equal(row.from, displayed(beforeStats, beforeAttack), row.id);
    assert.equal(row.to, displayed(afterStats, afterAttack), row.id);
  }
  assert.equal(equipRecommended(live, game, member, { prioritizeJobSkills: true }), 0);
});

test('固定サブ武器を外す両手武器への交換を防ぐ・空欄も固定できる', () => {
  const { game, member, add } = setup();
  member.equip.weapon = makeGear(game, 'sword_t1');
  member.learned.push('gladiator_P06'); member.loadout.passives.push('gladiator_P06');
  member.equip.offhand = makeGear(game, 'sword_t1');
  const off = member.equip.offhand;
  member.equipmentLocks = { offhand: true, body: true };
  add('greatsword_t3', { enh: 100 });
  add('heavy_body_t3');
  equipRecommended(data, game, member);
  assert.equal(member.equip.offhand.uid, off.uid);
  assert.equal(member.equip.body, null);
  assert.equal(canEquip(data, member, 'offhand', off).ok, true);
});

test('役割に合ったエンチャントを比較する', () => {
  const { game, member, add } = setup('white_mage');
  add('staff_t1');
  const healer = add('staff_t1');
  healer.enchants = [{ stat: 'HEAL_POWER', value: 20 }];
  equipRecommended(data, game, member);
  assert.equal(member.equip.weapon.uid, healer.uid);
});

test('アクセサリーの入れ替えはHPを途中で減らさず所有数も維持する', () => {
  const { game, member, add } = setup();
  const id = [...data.equipment.values()].find(e => e.slot === 'accessory').id;
  member.equip.accessory1 = makeGear(game, id, { affixes: { HP: 100 } });
  const better = add(id, { affixes: { HP: 120 } });
  member.hp = computeStats(data, member).hp;
  const hp = member.hp;
  const otherBefore = JSON.stringify(game.party.slice(1));
  equipRecommended(data, game, member);
  assert.equal(member.hp, hp);
  assert.ok(Object.values(member.equip).some(g => g?.uid === better.uid));
  const all = [...game.storage.gear, ...Object.values(member.equip).filter(Boolean)];
  assert.equal(all.length, 2);
  assert.equal(new Set(all.map(g => g.uid)).size, 2);
  assert.equal(JSON.stringify(game.party.slice(1)), otherBefore);
  assert.equal(equipRecommended(data, game, member), 0);
});

test('同点なら現在装備を維持し、固定枠はJSON保存後も有効', () => {
  const { game, member, add } = setup();
  member.equip.weapon = makeGear(game, 'greatsword_t1');
  const current = member.equip.weapon.uid;
  add('greatsword_t1');
  assert.equal(equipRecommended(data, game, member), 0);
  assert.equal(member.equip.weapon.uid, current);
  member.equipmentLocks = { weapon: true };
  add('greatsword_t3');
  const restored = JSON.parse(JSON.stringify(game));
  equipRecommended(data, restored, restored.party[0]);
  assert.equal(restored.party[0].equip.weapon.uid, current);
});

// Seed 1, first town visit after battle 20 in the #586 natural-progress comparison.
// Keep the actor and a minimized subset of their warehouse that exhibits the
// same beam omission; the preview is enabled only for this test.
const elementalistSnapshot = new URL('./fixtures/weighted-recommendation-elementalist.json', import.meta.url);
for (const locked of [false,true]) test(`重量制の精霊術士：合法な胴防具を再評価する${locked?'（空の固定枠は維持）':''}`, async () => {
  const { loadLiveData } = await import('../verification/difficulty-design/live-data.mjs');
  const { readJson } = await import('./helpers.js');
  const { installIntroEquipmentTrial } = await import('../js/intro-equipment-trial.js');
  const { equipmentWeight } = await import('../js/equipment-weight.js');
  const { effectiveSkill, skillWeaponBlock } = await import('../js/growth.js');
  // Scope this profile to this test; don't mutate the shared live data object.
  const preview = { ...await loadLiveData() };
  if (!preview.introEquipmentTrial) {
    const enabled = name => ({...readJson(name), enabled:true});
    installIntroEquipmentTrial(preview, enabled('intro_equipment_trial.json'),
      [2,3,4,5,6,7].map(star => enabled(`star${star}_equipment_trial.json`)), enabled('cloak_accessory_equipment_trial.json'));
  }
  assert.equal(preview.introEquipmentTrial.maxStar, 12);
  assert.equal(preview.introEquipmentTrial.decor, true);
  // Replay the archived equipment-score comparison at its original sampled Lv.
  preview.balance = {...preview.balance, equipment_level_requirements:false};
  const {member, storage} = JSON.parse(readFileSync(elementalistSnapshot));
  const other = {id:'other', equip:{weapon:{uid:999,id:'sword_t1'}}};
  const game = {party:[member, other], storage};
  if (locked) {
    game.storage.gear.push(member.equip.body);
    member.equip.body = null;
    member.equipmentLocks = {body:true};
  }
  const owned = () => [...storage.gear, ...Object.values(member.equip).filter(Boolean)].map(g=>g.uid).sort((a,b)=>a-b);
  const existingUids = owned();
  const skills = member.loadout.actions.map(id=>effectiveSkill(preview, member, preview.skills.get(id)));
  const protectedSkills = skills.filter(skill => !skillWeaponBlock(preview, member, skill));
  const intact = structuredClone(other);
  equipRecommended(preview, game, member);
  // 引き継いだ技を維持しながら、弓から魔力の高い両手杖へ交換できる。
  assert.equal(member.equip.weapon?.id, 'staff_2h_s2');
  assert.equal(member.equip.weapon?.uid, 59);
  const weight = equipmentWeight(preview, member);
  assert.equal(weight.ok, true);
  assert.equal(weight.cap, 12);
  if (!locked) {
    assert.equal(member.equip.body?.uid, 6);
    assert.equal(member.equip.arm?.uid, 52);
    assert.equal(weight.total, 11);
    const {def,res,hp,mp} = computeStats(preview, member);
    assert.deepEqual({def,res,hp,mp}, {def:45,res:71,hp:239,mp:71});
  } else {
    assert.equal(member.equip.body, null);
    assert.equal(member.equip.head, null);
    assert.equal(member.equip.arm?.uid, 52);
    assert.equal(weight.total, 9);
    const {def,res,hp,mp} = computeStats(preview, member);
    assert.deepEqual({def,res,hp,mp}, {def:41,res:63,hp:239,mp:69});
    assert.ok(storage.gear.some(g => g.uid === 56), '固定された空欄に胴防具を追加しない');
  }
  assert.ok(protectedSkills.every(skill => !skillWeaponBlock(preview, member, skill)));
  assert.deepEqual(owned(), existingUids);
  assert.deepEqual(game.party[1], intact);
  assert.equal(equipRecommended(preview, game, member), 0);
});

test('公開戦士の装備推薦は素手のSTRだけでなく装備中の武技力を比べる', async () => {
  const live = await loadLiveData();
  const game = createNewGame(live,defaultPartySpecs(live));
  const member = game.party.find(row=>row.job==='warrior');
  member.ap = 100;
  const id = 'V2-warrior-A01';
  learnAndEquipSkill(live,member,id);
  const main = makeGear(game,'cr1_sword',{effectSchema:2,affixGeneration:2});
  const misleading = makeGear(game,'sword_t1',{affixes:{STR:2},effectSchema:2,affixGeneration:2});
  // The only choice is the primary sword; no other slot can affect the score.
  member.equip.weapon = main;
  member.equipmentLocks = Object.fromEntries(SLOTS.filter(slot=>slot!=='weapon').map(slot=>[slot,true]));
  game.storage.gear = [misleading];
  const alternative = {...member,equip:{...member.equip,weapon:misleading}};
  assert.equal(skillWeaponBlock(live,member,live.skills.get(id)),'');
  assert.equal(skillWeaponBlock(live,alternative,live.skills.get(id)),'');
  assert.ok(computeStats(live,alternative).str>computeStats(live,member).str);
  assert.ok(equipmentAttackPreview(live,member).weaponBase>equipmentAttackPreview(live,alternative).weaponBase);
  assert.ok(equipmentAttackPreview(live,member).normal>equipmentAttackPreview(live,alternative).normal);
  equipRecommended(live,game,member);
  assert.equal(member.equip.weapon.uid,main.uid);
});


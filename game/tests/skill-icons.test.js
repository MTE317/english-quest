import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SKILL_ICON_IDS, PHYSICAL_SKILL_ELEMENTS, MAGIC_SKILL_ELEMENTS, skillIconInfo } from '../js/ui/skill-icons.js';
import { realGameData } from './helpers.js';
import { effectiveSkill, skillMaxLevel } from '../js/growth.js';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeFixedEquipmentGear } from '../js/fixed-equipment.js';
import { design } from '../js/f2.js';

const data = realGameData();
const memberWith = (kind, extra = {}) => {
  const def = [...data.equipment.values()].find(item => item.slot === 'weapon' && item.kind === kind);
  assert.ok(def, kind);
  return { equip: { weapon: { id: def.id, ...extra } }, learned: [], skillLevels: {} };
};

test('26種類の素材を共用し、すべて実体が32×32pxのPNGである', () => {
  assert.equal(SKILL_ICON_IDS.length, 26);
  assert.equal(new Set(SKILL_ICON_IDS).size, 26);
  for (const id of SKILL_ICON_IDS) {
    const png = readFileSync(new URL(`../art/skills/${id}.png`, import.meta.url));
    assert.equal(png.subarray(1, 4).toString(), 'PNG', id);
    assert.equal(png.readUInt32BE(16), 32, id);
    assert.equal(png.readUInt32BE(20), 32, id);
  }
});

test('パッシブと奥義は主効果や属性を問わずそれぞれ専用の共通アイコンになる', () => {
  for (const kind of ['attack', 'heal_all', 'party_buff', 'passive']) {
    assert.equal(skillIconInfo(data, { kind, isFinal: true, elements: ['fire'] }).id, 'ultimate');
  }
  assert.equal(skillIconInfo(data, { kind: 'passive', effect: { base: 'mag' } }).id, 'passive');
  assert.equal(skillIconInfo(data, { kind: 'common' }).id, 'passive');
  for (const kind of ['heal', 'heal_all', 'revive', 'cure', 'cure_all', 'mp_give']) assert.equal(skillIconInfo(data, { kind }).id, 'healing');
  for (const kind of ['self_buff', 'party_buff', 'ally_buff', 'imbue']) assert.equal(skillIconInfo(data, { kind }).id, 'support');
  for (const kind of ['status', 'debuff', 'utility']) assert.equal(skillIconInfo(data, { kind }).id, 'hindrance');
});

test('物理と魔法を分け、固定属性・無属性・複合属性を表示できる', () => {
  for (const id of [...PHYSICAL_SKILL_ELEMENTS, ...MAGIC_SKILL_ELEMENTS]) {
    assert.equal(skillIconInfo(data, { kind: 'attack', effect: { base: 'phys', element: id } }).id, `physical-${id}`);
  }
  for (const id of MAGIC_SKILL_ELEMENTS) {
    assert.equal(skillIconInfo(data, { kind: 'attack', effect: { base: 'mag' }, elements: [id] }).id, `magic-${id}`);
  }
  assert.equal(skillIconInfo(data, { kind: 'attack', effect: { base: 'mag' } }).id, 'magic-none');
  const composite = skillIconInfo(data, { kind: 'attack', effect: { base: 'mag' }, elements: ['ice', 'water'] });
  assert.equal(composite.id, 'magic-ice');
  assert.ok(composite.label.includes('氷／水'));
});

test('武器依存は装備武器と攻撃計算に従い、固定属性物理を魔法と取り違えない', () => {
  const weaponSkill = { kind: 'attack', elements: ['fire'], effect: { base: 'weapon' } };
  for (const [weapon, expected] of [['sword','physical-slash'], ['hammer','physical-blunt'], ['spear','physical-pierce'], ['staff','magic-none'], ['fan','magic-wind']]) {
    assert.equal(skillIconInfo(data, weaponSkill, memberWith(weapon)).id, expected);
  }
  assert.equal(skillIconInfo(data, weaponSkill, { equip: {} }).id, 'physical-blunt');
  const fixed = { ...weaponSkill, effect: { base: 'weapon', element: 'light' } };
  assert.equal(skillIconInfo(data, fixed, memberWith('sword')).id, 'physical-light');
  const skill = data.skills.get('hunter_A01');
  assert.equal(skillIconInfo(data, skill, { equip: {} }).id, 'physical-pierce', '武器未装備でも対応武器で予告する');
  assert.equal(skillIconInfo(data, data.skills.get('paladin_A01'), memberWith('sword')).id, 'physical-light');
  assert.equal(skillIconInfo(data, data.skills.get('dark_knight_A03'), memberWith('sword')).id, 'physical-dark');
  assert.equal(skillIconInfo(data, data.skills.get('black_mage_A01'), memberWith('sword')).id, 'magic-fire');
  assert.equal(skillIconInfo(data, data.skills.get('black_mage_U01'), memberWith('sword')).id, 'ultimate');
});

test('全技能・全習得Lvが有効な画像へ対応し、キャラの技能や装備を変更しない', () => {
  const member = memberWith('sword');
  const before = structuredClone(member);
  for (const skill of data.skills.values()) {
    for (let level = 1; level <= (skill.effect?.levels?.length ?? 0) + 1; level++) {
      const preview = { ...member, learned: [skill.id], skillLevels: { [skill.id]: level } };
      assert.ok(SKILL_ICON_IDS.includes(skillIconInfo(data, effectiveSkill(data, preview, skill), preview).id), `${skill.id} Lv${level}`);
    }
  }
  assert.deepEqual(member, before);
});

// 旧763技能のfixtureだけでは現在のF2変更前属性を検出できなかった。
// 実際の公開ローダーと装備個体データを使い、全職を横断する。

const live = await loadPublicGameData();
const liveGame = createNewGame(live, defaultPartySpecs(live));
const liveMember = liveGame.party[0];
const weaponModels = [...new Map(live.fixedEquipmentCatalog.models.filter(model => model.category === 'weapon')
  .map(model => [JSON.stringify([model.subtype, model.fixed.native_element, model.fixed.mag_ref > 0]), model])).values()];
const liveWeapons = [undefined, ...weaponModels.map(model => makeFixedEquipmentGear(live.fixedEquipmentCatalog, liveGame, model.id))];
const liveSword = liveWeapons.find(gear => gear?.id === 'weapon_sword_1h_s1')
  ?? makeFixedEquipmentGear(live.fixedEquipmentCatalog, liveGame, 'weapon_sword_1h_s1');
const swordMember = { ...liveMember, equip: { weapon: liveSword } };
const icon = id => skillIconInfo(live, live.skills.get(id), swordMember);

test('属性変更、DEX物理、跳躍の具体的な回帰例は未習得でも現行属性を表示する', () => {
  const expected = {
    'V2-shrine_maiden-A08': 'magic-wind',
    'V2-bard-A08': 'magic-earth',
    'V2-astrologer-A05': 'magic-ice',
    'V2-ninja-A05': 'magic-water',
    'V2-warrior_monk-A09': 'physical-water',
    'V2-warrior-A03': 'physical-blunt',
    'V2-knight-A07': 'physical-pierce',
    'V2-hunter-A01': 'physical-pierce',
    'V2-gunner-A09': 'physical-pierce',
    'V2-pirate-A09': 'physical-ice',
    'V2-hero-A06': 'physical-thunder',
    'V2-demon_lord-A02': 'physical-dark',
    'V2-hunter-A07': 'physical-blunt',
    'V2-ninja-A06': 'physical-pierce',
    'V2-dragoon-A02': 'physical-pierce',
    'V2-dragoon-U01': 'ultimate',
  };
  for (const [id, expectedIcon] of Object.entries(expected)) assert.equal(icon(id).id, expectedIcon, id);
});

test('複合属性・選択属性・武器依存を代表アイコンとタイトルで識別する', () => {
  for (const [id, expected, label] of [
    ['V2-necromancer-A03', 'magic-dark', '闇／氷'],
    ['V2-necromancer-A04', 'magic-dark', '闇／火'],
    ['V2-jester-A08', 'magic-dark', '闇／雷'],
    ['V2-alchemist-A03', 'magic-fire', '火／氷'],
    ['V2-spellblade-A09', 'physical-fire', '火／氷／雷／斬'],
    ['V2-onmyoji-A07', 'magic-light', '光／闇・属性を選択'],
    ['V2-sage-A04', 'magic-fire', '火／氷／風／地／雷／水・属性を組み合わせる'],
  ]) {
    const info = icon(id);
    assert.equal(info.id, expected, id);
    assert.ok(info.label.includes(label), id + ': ' + info.label);
  }
  const field = icon('V2-elementalist-A08');
  assert.ok(field.label.includes('場の属性に依存'));
  assert.ok(icon('V2-spellblade-A04').label.includes('付与属性に対応'));
  // 個体の固有属性は武器種の旧属性より優先する。
  const generic = {kind:'attack',effect:{base:'weapon'}};
  for (const model of weaponModels) {
    const gear = makeFixedEquipmentGear(live.fixedEquipmentCatalog, liveGame, model.id);
    const info = skillIconInfo(live, generic, {...liveMember,equip:{weapon:gear}});
    const native = model.fixed.native_element.split('|').filter(e=>e!=='none')[0] ?? 'none';
    const family = model.fixed.mag_ref > 0 && !PHYSICAL_SKILL_ELEMENTS.includes(native) ? 'magic' : 'physical';
    assert.equal(info.id, family+'-'+native, model.id);
  }
});

test('公開版の全50職895技能、全習得Lv、武器依存技の全武器属性パターンでマスターと戦闘用技能の表示が一致する', () => {
  assert.equal(live.skills.size, 895);
  assert.equal(new Set([...live.skills.values()].map(s=>s.job)).size, 50);
  const before = JSON.stringify([...live.skills.values()]);
  const beforeWeapons = structuredClone(liveWeapons);
  const beforeMember = structuredClone(liveMember);
  for (const s of live.skills.values()) {
    // 武器を参照しない技能は未装備・剣で十分。武器依存の技能だけ全固有属性を展開。
    const weaponDependent = ['attack','jump'].includes(s.kind) && !s.isFinal
      && (s.effect.base === 'weapon' || s.kind === 'jump'
        || s.effect.levels?.some(row=>row.effect?.base==='weapon'));
    for (const weapon of weaponDependent ? liveWeapons : [undefined,liveSword]) {
      for (let level=0;level<=skillMaxLevel(s);level++) {
        const member = {...liveMember,job:s.job,equip:{weapon},learned:level?[s.id]:[],skillLevels:{[s.id]:level}};
        const context = s.id+' Lv'+level+' '+(weapon?.id??'unarmed');
        const resolved=effectiveSkill(live,member,s);
        const rawIcon=skillIconInfo(live,s,member);
        assert.deepEqual(rawIcon,skillIconInfo(live,resolved,member),context);
        assert.ok(SKILL_ICON_IDS.includes(rawIcon.id),context);
        if (s.isFinal) assert.equal(rawIcon.id,'ultimate',context);
        else if (s.kind==='passive') assert.equal(rawIcon.id,'passive',context);
        else if (['attack','jump'].includes(s.kind)) {
          assert.match(rawIcon.id,/^(physical|magic)-/,context);
          const fixed=design(s)?.fixed;
          if (fixed?.length) assert.equal(rawIcon.id.split('-')[1],fixed[0],context);
          if (resolved.effect.base==='dex') assert.match(rawIcon.id,/^physical-/,context);
        }
        assert.deepEqual(member.equip,{weapon},context);
        assert.deepEqual(member.learned,level?[s.id]:[],context);
        assert.deepEqual(member.skillLevels,{[s.id]:level},context);
      }
    }
  }
  assert.equal(JSON.stringify([...live.skills.values()]),before);
  assert.deepEqual(liveWeapons,beforeWeapons);
  assert.deepEqual(liveMember,beforeMember);
});

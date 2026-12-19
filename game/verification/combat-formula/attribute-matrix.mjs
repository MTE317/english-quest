// Attribute-only comparison using released world/gear/skill masters and the opt-in engine's element resolver.
// Run from repository root: node game/verification/combat-formula/attribute-matrix.mjs [--details]
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { commonWeaponSupport, computeStats, gearDef, makeGear, spellPower, weaponPower, canEquip } from '../../js/character.js';
import { weaponAbilityContribution } from '../../js/combat-rulebook.js';
import { dropRefreshPool } from '../../js/drop-refresh.js';
import { commonAffixV2Candidates } from '../../js/affix-rulebook-v2.js';
import { makeEnemy, elementMul, attackProfile } from '../../js/battle.js';
import { affinityAverage, attackReference, defenseFactor, splitAffinityLabel, splitDamage } from '../../js/combat-formula.js';
import { craftAccess } from '../../js/craft-access.js';

const modes = ['A', 'B', 'C', 'C50'];
const cases = [
  { id: 'normal', label: '通常攻撃', job: 'warrior', kind: 'sword', add: 'thunder' },
  { id: 'weapon', label: '武器属性依存技', skill: 'warrior_A01', kind: 'sword', add: 'thunder' },
  { id: 'physical-fixed', label: '物理固定の武器技', skill: 'ninja_A03', kind: 'dagger' },
  { id: 'magic-fixed', label: '魔法固定の武器技', skill: 'berserker_A06', kind: 'axe', add: 'thunder' },
  { id: 'hybrid', label: '複合属性の武器技', skill: 'gambler_A04', kind: 'gun', add: 'fire' },
  { id: 'spell', label: '純粋な攻撃魔法', skill: 'black_mage_A01', kind: 'tome', add: 'thunder' },
  { id: 'stat', label: '能力依存攻撃', skill: 'monk_A03', kind: 'fist', add: 'thunder' },
  { id: 'imbue', label: '魔法剣士の属性付与', skill: 'spellblade_A04', kind: 'sword', add: 'thunder', buff: 'spellblade_A01' },
  { id: 'imbue-normal', label: '魔法剣士の属性付与中の通常攻撃（追加照合）', job: 'spellblade', kind: 'sword', add: 'thunder', buff: 'spellblade_A01' },
  { id: 'multi-weapon', label: '複数属性武器', job: 'thief', kind: 'dagger' },
  { id: 'affix', label: '属性追加エンチャント', skill: 'ninja_A03', kind: 'dagger', add: 'thunder', compareNoAffix: true },
  { id: 'dual', label: '二刀流', job: 'ninja', kind: 'sword', add: 'thunder', offhand: ['dagger', 'fire'] },
  { id: 'neutral', label: '無属性武器・無属性スキル', job: 'black_mage', kind: 'tome', second: 'monk_A03' },
];
const data = await loadLiveData({legacySkillFixtures:true});
const rules = data.balance.loot_refresh.rarityFirst;
const round = n => Math.round(n * 100) / 100;
function groupEnemyIds(star) {
  // Use all distinct published fixed-stat IDs that are actually found in a route
  // of this star; ignore rank mismatches on reused IDs instead of silently re-tiering.
  const ids = new Map();
  for (const node of data.worldRoutes.nodes.filter(n => n.rank === star)) {
    const choices = [...(node.pool ?? []), ...(node.sections ?? []).flatMap(s => s.pool ?? []),
      ...Object.values(node.fixedBattles ?? {}).flatMap(x => [x.boss, ...(x.enemies ?? [])])];
    for (const id of choices) {
      const m = data.monsters.get(id);
      if (!m?.fixedStats || m.rank !== star || ids.has(id)) continue;
      ids.set(id, makeEnemy(data, id, { lv: m.fixedStats.level, dungeonId: node.id, boss: m.isBoss }));
    }
  }
  assert(ids.size, 'No released enemies at star ' + star);
  return [...ids.values()];
}
const game = createNewGame(data, defaultPartySpecs(data));
function newGear(star, kind, add = null) {
  const key = add ? 'ELEMENT:' + add : null;
  const choices = dropRefreshPool(data, star).flatMap(row => row.defs).filter(def => def.slot === 'weapon' && def.kind === kind
    && !def.addedElement && !Object.keys(def.intrinsicEffects ?? {}).some(k => k.startsWith('ELEMENT:'))
    && (!key || commonAffixV2Candidates(data, def).some(a => a.id === key)));
  assert(choices.length, JSON.stringify({ star, kind, add }));
  const def = choices[0];
  const rarity = 'uncommon'; // Same rarity with and without an element.
  const gear = makeGear(game, def.id, { rarity, enh: 0, affixes: key ? {[key]: data.affixV2.registry.get(key).min} : {} });
  Object.assign(gear, { dropRefresh: true, dropRarityGeneration: 1, dropRarityFill: rules.gapFill[1],
    dropRarityEnhance: rules.enhanceGapPerLevel, dropRarityStarOneBase: rules.starOneWeaponBase });
  const recipe = craftAccess(data, def)?.recipe;
  if (recipe?.weaponBase != null) gear.craftWeaponBase = recipe.weaponBase;
  if (def.dropBaseMultiplier != null) gear.dropBaseMultiplier = def.dropBaseMultiplier;
  const fixed = data.dropRefreshFixedIdentity?.get(def.id);
  if (fixed || recipe?.fixedEffects) gear.craftFixedEffects = {...fixed,...recipe?.fixedEffects};
  return gear;
}
function memberFor(job, star, weapon, offhand) {
  const duals = offhand ? [...data.skills.values()].filter(s => s.kind === 'passive'
    && s.effect.dual_wield_types?.includes('sword') && s.effect.dual_wield_types?.includes('dagger')) : [];
  if (offhand) assert(duals.length);
  const learned = duals.slice(0, 1).map(s => s.id);
  const m = { ...game.party[0], job, lv: [4,8,12,16,20,22,24][star-1], learned,
    loadout: { actions: [], passives: learned }, equip: { weapon, ...(offhand ? {offhand} : {}) } };
  assert(canEquip(data, m, 'weapon', weapon).ok, job + ' ' + weapon.id);
  if (offhand) assert(canEquip(data, m, 'offhand', offhand).ok, job + ' ' + offhand.id);
  return m;
}
function plannedStrikes(test, star, noAffix = false) {
  const skill = test.skill ? data.skills.get(test.skill) : null;
  const job = test.job ?? skill.job;
  const gear = newGear(star, test.kind, noAffix ? null : test.add);
  const other = test.offhand ? newGear(star, ...test.offhand) : null;
  const m = memberFor(job, star, gear, other);
  const spellblade = /^spellblade_/.test(test.skill ?? '') && !!test.buff;
  const buff = test.buff ? data.skills.get(test.buff).effect.rules.enchant : null;
  assert(!test.buff || buff?.element, 'Missing enchant definition ' + test.buff);
  const ally = buff ? { weaponEnchant: { ...buff, remaining: 1 } } : {};
  const weight = getAveragedMultiplier(skill);
  const make = (member, strikeSkill, offhand, multiplier, state = {}) => {
    const weapon = offhand ? member.equip.offhand : member.equip.weapon;
    const wt = data.weaponTypes.get(gearDef(data, weapon).kind);
    const st = computeStats(data, member);
    const base = strikeSkill?.effect.base ?? 'weapon';
    const aux = { common: commonWeaponSupport(data, member, weapon), spell: spellPower(data, member, weapon),
      weapon: weaponPower(data, member, weapon) };
    const derived = { ...st, weaponAbility: weaponAbilityContribution(data, st, wt) };
    const profile = base === 'phys' ? { weights: {str: 1} } : base === 'mag' ? { weights: {mag: 1} }
      : { weights: spellblade ? {weaponAbility: .5, mag: .5} : {weaponAbility: 1}, equipment: ['weapon', 1] };
    const basePower = attackReference(profile, derived, aux) * multiplier;
    assert(Number.isFinite(basePower) && basePower > 0, test.id + ': missing reference');
    return { m: member, skill: strikeSkill, offhand, state, basePower };
  };
  const result = [make(m, skill, false, weight, ally)];
  if (other) result.push(make(m, null, true, data.combatRulebook.weaponBalance.secondHand));
  // Same test group, two independent actions: do not sum them as a single actual hit.
  if (test.second) {
    const second = data.skills.get(test.second);
    const fist = newGear(star, 'fist');
    result.push(make(memberFor(second.job, star, fist), second, false, getAveragedMultiplier(second)));
  }
  return result;
}
function getAveragedMultiplier(skill) {
  const g = skill?.effect.rules?.gamble;
  return g ? g.win * g.chance + g.fail * (1 - g.chance) : skill?.effect.m ?? 1;
}
function resolve(strikes, enemy, mode) {
  const formula = { mode: 'split', equipmentElements: mode };
  return strikes.map(({ m, skill, offhand, state, basePower }) => {
    const rate = id => elementMul(data, enemy, id);
    const { elements, elementShares } = attackProfile(data, m, state, enemy, skill, offhand, rate, formula);
    const share = id => elementShares?.get(id) ?? 1/elements.length;
    const value = splitDamage(basePower, elements,(id, physical) => rate(id) * defenseFactor(physical ? enemy.def : enemy.res),elementShares);
    const affinity = affinityAverage(elements, rate, elementShares);
    const parts = elements.map(id => ({ id, share: share(id) }));
    assert(Math.abs(parts.reduce((sum,x) => sum+x.share,0)-1)<1e-9);
    return { weapon: (offhand ? m.equip.offhand : m.equip.weapon).id, skill: skill?.id ?? 'attack',
      elements, parts, basePower: round(basePower), affinity: round(affinity), affinityLabel: splitAffinityLabel(affinity), damage: round(value) };
  });
}
const allEnemies = new Map(Array.from({length: 7}, (_,i) => [i+1,groupEnemyIds(i+1)]));
const detail = [], summary = [];
for (let star = 1; star <= 7; star++) for (const test of cases) {
  const enemies = allEnemies.get(star);
  const strikes = plannedStrikes(test, star);
  const no = test.compareNoAffix ? plannedStrikes(test, star, true) : null;
  if (no) assert.equal(strikes[0].m.equip.weapon.id, no[0].m.equip.weapon.id, 'Affix control changes weapon');
  const rows = [];
  for (const enemy of enemies) {
    const row = { star, case: test.id, enemy: enemy.monsterId, def: enemy.def, res: enemy.res };
    for (const mode of modes) {
      row[mode] = resolve(strikes, enemy, mode);
      if (no) row[mode+'NoAffix'] = resolve(no, enemy, mode);
    }
    if (['normal','weapon','spell','stat','multi-weapon','dual','neutral'].includes(test.id)) {
      assert.deepEqual(row.A, row.B, test.id + ': A/B');
      assert.deepEqual(row.A, row.C, test.id + ': A/C');
      assert.deepEqual(row.A, row.C50, test.id + ': A/C50');
    }
    rows.push(row);
  }
  detail.push(...rows);
  // Use totals over case strikes to compare two-hand events; neutral actions are
  // aggregated only for reporting, never actually counted as one game's action.
  const value = (r,key) => r[key].reduce((sum, strike) => sum + strike.damage, 0);
  const wins = Object.fromEntries(modes.map(m => [m, rows.filter(x => modes.filter(n=>n!==m)
    .every(n=>value(x,m)>value(x,n)+.01)).length]));
  const comparisons = Object.fromEntries(modes.slice(1).map(m => [m, {
    improve: rows.filter(x=>value(x,m)>value(x,'A')+.01).length,
    worsen: rows.filter(x=>value(x,m)+.01<value(x,'A')).length,
    max: round(Math.max(...rows.map(x=>value(x,m)-value(x,'A')))),
    min: round(Math.min(...rows.map(x=>value(x,m)-value(x,'A')))),
  }]));
  const mean = key => round(rows.reduce((sum,r)=>sum+value(r,key),0)/rows.length);
  const shares = Object.fromEntries(modes.map(m=>[m,rows[0][m].map(x=>x.elements.join('+')).join(' / ')]));
  const weightShares = rows[0].C50.map(x=>x.parts.map(p=>p.id+':'+round(p.share*100)+'%').join('+')).join(' / ');
  if (test.id === 'physical-fixed') assert.equal(rows[0].C50[0].parts.find(p=>p.id==='slash')?.share,.75,
    'C50 fixed slash × dagger must make slash 75%');
  if (test.id === 'imbue' || test.id === 'imbue-normal') assert.deepEqual(rows[0].C50[0].parts,[{id:'fire',share:1}],
    'C50 temporary runes preserve explicit fire replacement');
  const c50ClassChanged = rows.filter(x=>x.C50.some((s,i)=>s.affinityLabel!==x.C[i].affinityLabel)).length;
  const c50VsC = { improve: rows.filter(x=>value(x,'C50')>value(x,'C')+.01).length,
    worsen: rows.filter(x=>value(x,'C50')+.01<value(x,'C')).length, affinityLabelChanged: c50ClassChanged };
  summary.push({ star, case: test.id, label: test.label, targets: rows.length, shares, C50Weights: weightShares, uniqueBest: wins, comparisons, c50VsC,
    mean: Object.fromEntries(modes.map(m=>[m,mean(m)])),
    noAffix: no ? Object.fromEntries(modes.map(m=>[m,mean(m+'NoAffix')])) : undefined });
}
if (process.argv.includes('--csv')) {
  console.log('star,case,targets,A_elements,B_elements,C_elements,C50_elements,C50_weights,A_mean,B_mean,C_mean,C50_mean,B_up,B_down,C_up,C_down,C50_up,C50_down,C50_vs_C_up,C50_vs_C_down,C50_vs_C_affinity_label_changed,A_no_affix,B_no_affix,C_no_affix,C50_no_affix');
  for (const x of summary) {
    console.log([x.star,x.case,x.targets,...modes.map(m=>x.shares[m]),x.C50Weights,...modes.map(m=>x.mean[m]),
      ...modes.slice(1).flatMap(m=>[x.comparisons[m].improve,x.comparisons[m].worsen]),
      x.c50VsC.improve,x.c50VsC.worsen,x.c50VsC.affinityLabelChanged,...modes.map(m=>x.noAffix?.[m] ?? '')].join(','));
  }
} else console.log(JSON.stringify(process.argv.includes('--details') ? {summary,detail} : summary,null,2));

import { displayPercent as percent, displayPercentPoints, displayMultiplier } from '../ui-number-format.js';
import { effectiveSkill, learnedSkillLevel, skillMaxLevel } from '../growth.js?v=collection-xp-d-1';
import { skillMp } from '../battle.js?v=collection-xp-d-1';
import { upgradeLabels } from './skill-upgrade-labels.js';
import { el } from '../dom.js?v=step9-debug-cleanup-1';

// 攻撃・回復等の式に使う強さは、係数を直接見せず同じ技能のLv1を100%とする。
const relative = new Set([
  'm', 'arcana_barrier.m', 'blessing.counter.m', 'blessing.m', 'counter.m', 'evasion_counter',
  'garden.heal', 'garden.mark.m', 'garden.regen.m', 'garden.reserveHeal', 'heal_ally_after_attack',
  'horizon.m', 'horizon.petHeal', 'horizon_pet_normal_follow', 'industry.repair', 'industry.shield',
  'jump.m', 'kill_followup.m', 'legendFirst.counter', 'legendFirst.heal', 'legendFirst.magicShield',
  'legendFirst.shield', 'normal_follow_up.multiplier', 'regen.m', 'sea_bleed_follow', 'song_end.heal',
  'sovereign.elementShield', 'sovereign.shield', 'sovereign_passive.partyFollowup',
  'stagecraft.puppetShield', 'stagecraft.repairM', 'support_refresh.barrier.m', 'support_refresh.regen',
  'tactics_shield_counter', 'unacted_followup',
]);
const units = {
  'arcana_cure.limit': '種類', cure_limit: '種類', 'support_refresh.count': '種類', 'clones.count': '回',
  'garden_passive.regenTurns': '回', 'garden.extend': '行動', 'garden_passive.mealTurns': '行動',
  'garden_passive.debuffTurns': '行動', 'support_refresh.fieldTurns': '行動',
  'support_refresh.statusTurns': '行動', sea_enchant_extend: '行動', song_extend: '巡／行動',
};
const orderLabels = {
  damage: '次の攻撃強化', guard: '次の被ダメージ軽減', speed: '次巡の素早さ上昇',
  exploit: '弱体時の攻撃強化', partyDamage: '全員の攻撃強化', partyGuard: '全員の被ダメージ軽減',
  ultimate: '全員の攻撃・回復の強化', decisive: '攻撃・回復の強化', dex: '器用さ上昇', mag: '魔力上昇',
};
export const expansionLabels={
  knight:'反撃後の軽減率',thief:'次の仲間の命中補正',white_mage:'合計回復倍率',bard:'次の歌のMP軽減率',
  paladin:'加護倍率',warrior_monk:'全員の回復率',ascetic:'連撃の軽減率',executioner:'防御無視率',
  pirate:'仲間のMP軽減率',onmyoji:'封印・沈黙の基本付与率',dancer:'防御力・力上昇率',gambler:'成功時の倍率',
  apothecary:'毒の前倒し割合',saint:'蘇生時のHP割合',overlord:'障壁の最大HP比',
};
function labelFor(key, skill) {
  if(key==='bow_skill_mp_save')return '弓装備時の武器技MP軽減率';
  if(key==='expansion')return expansionLabels[skill.job];
  if(key==='substitute.save')return '回避後のMP軽減率';
  if(key==='thirdPower')return '反復三段階の威力';
  if(key==='sleepPower')return '睡眠時の威力';
  const rules = skill.effect.rules;
  if (key === 'next_damage.rate' && rules?.next_damage?.weaponOnly) return '次の武器攻撃の強化';
  if (key === 'next_damage.rate' && rules?.next_damage?.tag === 'gunshot') return '次の銃技の強化';
  if (key === 'arcana_prep.m' && rules.arcana_prep.kind === 'prescription') return '次の処方の回復倍率';
  if (key === 'm' && ['heal', 'heal_all'].includes(skill.kind)) return '基本回復量';
  if (['f2RescueShield','f2SelfShield'].includes(key)) return '発動時の障壁（最大HP比）';
  if (key==='f2Hit')return '命中';
  if (key==='f2Resist')return '異常耐性';
  if (key === 'tactics_order.rate') return orderLabels[rules.tactics_order.type];
  if (key === 'horizon.rate' && ['discount', 'ticket'].includes(rules.horizon.mp)) return 'MP軽減率';
  if (key === 'st.1' && skill.effect.st[0] === 'bleed') return '出血の基本付与率';
  return upgradeLabels[key];
}

function numbers(effect) {
  const result = new Map();
  function visit(obj, path) {
    if (typeof obj === 'number') result.set(path, obj);
    else if (obj && typeof obj === 'object') {
      for (const [k, value] of Object.entries(obj)) visit(value, path ? path + '.' + k : k);
    }
  }
  for (const [k, value] of Object.entries(effect)) {
    if (k !== 'levels') visit(value, k === 'rules' ? '' : k);
  }
  return result;
}

// 強化比較と性能詳細で表示名・数値パス・単位を共有する。詳細にはLv1比に変換する前の値を渡す。
export function* skillEffectMetrics(skill) {
  for (const [key, value] of numbers(skill.effect)) {
    yield { key, value, label: labelFor(key, skill), unit: units[key], multiplier: relative.has(key) };
  }
}


export function upgradePreview(data, member, skill) {
  const level = learnedSkillLevel(member, skill);
  if (!level || level >= skillMaxLevel(skill)) return null;
  // skillMp は本人の習得Lvで再解決する。仮のメンバーにして装備とパッシブの補正も揃える。
  const after = { ...member, skillLevels: { ...member.skillLevels, [skill.id]: level + 1 } };
  const first = numbers(effectiveSkill(data, member, skill, { level: 1 }).effect);
  const currentSkill = effectiveSkill(data, member, skill);
  const nextSkill = effectiveSkill(data, after, skill);
  const current = numbers(currentSkill.effect), next = numbers(nextSkill.effect);
  const rows = [];
  let indexed = false, mpRate = false;
  for (const key of new Set([...current.keys(), ...next.keys()])) {
    const a = current.get(key) ?? 0, b = next.get(key) ?? 0;
    if (a === b) continue;
    // 蘇生と反撃には同じ値の参照先が2つある。
    if (key === 'rate' && next.has('sovereign.revive')) continue;
    if (key === 'weapon_counter_bonus' && next.has('mod.counter_power')) continue;
    const label = labelFor(key, nextSkill);
    if (!label) continue;
    const index = relative.has(key) && first.get(key);
    const format = value => key==='expansion'&&skill.job==='thief'?displayPercentPoints(value):key === 'selected_normal_crit' ? '+' + displayMultiplier(value)
      : key === 'f2Resist' ? percent(value).replace('%', 'pt')
      : units[key] ? Math.floor(value) + units[key] : percent(index ? value / index : value);
    const before = format(a);
    let improved = format(b);
    // 表示桁数内で同じでも実際の強化があれば隠さない。
    if (before === improved) improved += b > a ? '（微増）' : '（微減）';
    indexed ||= Boolean(index);
    mpRate ||= label.includes('MP軽減');
    rows.push({ label: label + (index ? '※' : ''), before, after: improved });
  }
  if (skill.kind !== 'passive') {
    const before = skillMp(data, member, skill), improved = skillMp(data, after, skill);
    if (before === improved && currentSkill.mp !== nextSkill.mp) {
      rows.push({ label: '基礎消費MP', before: String(currentSkill.mp), after: String(nextSkill.mp) });
    }
    rows.push({ label: '消費MP', before: String(before), after: String(improved) });
  }
  return { level, rows, indexed, mpRate };
}

export function skillUpgradeView(data, member, skill) {
  const preview = upgradePreview(data, member, skill);
  if (!preview) return null;
  const { level, rows, indexed, mpRate } = preview;
  return el('div', { class: 'skill-comparison' },
    el('div', { class: 'skill-compare-line skill-compare-head' },
      el('span', {}, '強化内容'), el('span', {}, 'Lv' + level), el('span', {}, '→'), el('span', {}, 'Lv' + (level + 1))),
    rows.map(row => el('div', { class: 'skill-compare-line' },
      el('span', {}, row.label), el('span', {}, row.before), el('span', {}, '→'),
      el('strong', { class: row.before === row.after ? '' : 'skill-improved' }, row.after))),
    indexed ? el('p', { class: 'small muted' }, '※ この技能のLv1を100%とした強さ') : null,
    mpRate ? el('p', { class: 'small muted' }, '軽減上限や端数の切り上げで消費MPが変わらない場合があります。') : null);
}

import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { gearDef, gearEffects } from '../character.js?v=enemy-redesign-runtime-3';
import { effectiveSkill } from '../growth.js?v=enemy-redesign-runtime-3';
import { design } from '../f2.js';
import { fixedBattleWeaponType } from '../fixed-equipment-combat.js?v=fixed-equipment-combat-v1';

export const PHYSICAL_SKILL_ELEMENTS = Object.freeze(['slash', 'blunt', 'pierce']);
export const MAGIC_SKILL_ELEMENTS = Object.freeze(['fire', 'ice', 'wind', 'earth', 'thunder', 'water', 'light', 'dark', 'none']);
export const SKILL_ICON_IDS = Object.freeze([
  ...[...PHYSICAL_SKILL_ELEMENTS, ...MAGIC_SKILL_ELEMENTS].map(id => `physical-${id}`),
  ...MAGIC_SKILL_ELEMENTS.map(id => `magic-${id}`),
  'healing', 'support', 'hindrance', 'passive', 'ultimate',
]);
const labels = { slash: '斬', blunt: '打', pierce: '突', fire: '火', ice: '氷', wind: '風',
  earth: '地', thunder: '雷', water: '水', light: '光', dark: '闇', none: '無' };
const healing = new Set(['heal', 'heal_all', 'revive', 'cure', 'cure_all', 'mp_give']);
const support = new Set(['self_buff', 'party_buff', 'ally_buff', 'imbue']);
const attacks = new Set(['attack', 'fixed_damage', 'delayed', 'jump']);

/** 武器依存技能は装備武器を参照。使用条件を満たさない場合は対応武器で予告する。 */
function weaponAppearance(data, skill, member) {
  const gear = member?.equip?.weapon;
  const def = gear ? gearDef(data, gear) : null;
  const allowed = skill.effect?.weapons?.length ? skill.effect.weapons
    : skill.effect?.require_weapon ? [skill.effect.require_weapon] : [];
  const current = def?.kind ?? 'unarmed';
  const compatible = !allowed.length || allowed.includes(current) || (current === 'unarmed' && allowed.includes('none'));
  const kind = compatible ? current : allowed[0];
  const native = data?.weaponTypes?.get(kind);
  const weapon = compatible && gear ? fixedBattleWeaponType(data, gear, native) : native;
  const elements = [...(weapon?.elements ?? ['blunt'])];
  if (compatible && def?.addedElement) elements.push(def.addedElement);
  if (compatible && gear) for (const key of Object.keys(gearEffects(gear, null, data, member))) {
    if (key.startsWith('ELEMENT:')) elements.push(key.slice(8));
  }
  return { magical: weapon?.attackStat === 'mag', elements };
}

/** 奥義・パッシブを優先し、ダメージ付き妨害は主効果の攻撃アイコンで示す。 */
export function skillIconInfo(data, skill = {}, member) {
  // 習得・セット・詳細では未解決のマスターを受け取る。戦闘で既に
  // 解決した技能はそのまま使い、全画面で同じLvの属性を表示する。
  if (skill.id && data?.skills?.get(skill.id) === skill) {
    skill = effectiveSkill(data, member ?? {}, skill);
  }
  if (skill.isFinal) return { id: 'ultimate', label: '奥義' };
  if (skill.kind === 'passive' || skill.kind === 'common') return { id: 'passive', label: 'パッシブ' };
  if (healing.has(skill.kind)) return { id: 'healing', label: '回復' };
  if (support.has(skill.kind)) return { id: 'support', label: '補助' };
  if (!attacks.has(skill.kind)) return { id: 'hindrance', label: '妨害' };

  const effect = skill.effect ?? {};
  const rules = effect.rules ?? {};
  const plan = design(skill);
  const weaponDependent = (effect.base ?? (['attack','jump'].includes(skill.kind) ? 'weapon' : 'mag')) === 'weapon';
  const weapon = weaponDependent ? weaponAppearance(data, skill, member) : null;
  const magical = weaponDependent ? weapon.magical && !rules.force_physical_weapon
    : !['phys', 'def', 'dex'].includes(effect.base);
  // F2の固定属性、複合・選択属性は戦闘側の定義を優先する。
  const fixed = plan?.fixed?.length ? plan.fixed
    : rules.sea_fixed?.length ? rules.sea_fixed
    : rules.industry?.elements?.length ? rules.industry.elements
    : effect.element && effect.element !== 'best' ? [effect.element]
    : !weaponDependent ? skill.elements ?? [] : [];
  const choices = rules.choose_element ?? effect.choose_element;
  const best = effect.element === 'best';
  const field = rules.support_refresh?.releaseField;
  let elements = choices?.length ? choices
    : best ? (skill.elements?.length ? skill.elements : ['wind', 'earth', 'water'])
    : field ? ['none']
    : fixed.length ? [...fixed] : weaponDependent ? weapon.elements : [];
  if (rules.secondary_element) elements = [...elements, rules.secondary_element];
  // 武器と固定属性を混ぜる技は代表画像を固定属性とし、武器属性もタイトルに表示。
  if (weaponDependent && fixed.length && plan?.type === '魔法属性武器') elements = [...elements, ...weapon.elements];
  elements = [...new Set(elements.filter(id => labels[id]))];
  if (elements.length > 1) elements = elements.filter(id => id !== 'none');
  if (!elements.length) elements = [magical ? 'none' : 'blunt'];
  const primary = elements[0];
  // 斬・打・突専用の魔法画像はない。属性が分かる物理画像を優先する。
  const family = magical && !PHYSICAL_SKILL_ELEMENTS.includes(primary) ? 'magic' : 'physical';
  const type = magical ? '魔法攻撃' : '物理攻撃';
  const hint = best ? '・有利な属性を選択'
    : choices?.length ? (rules.sovereign?.combine ? '・属性を組み合わせる' : '・属性を選択')
    : field ? '・場の属性に依存'
    : rules.adaptive_enchant ? '・付与属性に対応'
    : plan?.type === '代理' ? '・代理攻撃の属性に依存'
    : weaponDependent && (!fixed.length || plan?.type === '魔法属性武器') ? '・武器依存' : '';
  const attributeText = field || plan?.type === '代理' ? '' : '・' + elements.map(id => labels[id]).join('／');
  return { id: `${family}-${primary}`, label: `${type}${attributeText}${hint}` };
}

export function skillIcon(data, skill, member) {
  const info = skillIconInfo(data, skill, member);
  return el('span', { class: 'shop-item-icon skill-shop-icon', title: info.label, 'aria-hidden': 'true' },
    el('img', { class: 'skill-pixel-icon',
      src: new URL(`../../art/skills/${info.id}.png`, import.meta.url).href,
      width: 32, height: 32, alt: '', draggable: 'false', 'data-skill-icon': info.id }));
}

import { AFFIX_V4_GROUP_NAMES } from './affix-design-v4.js';
import { equipmentEffectValue } from './equipment-scaling.js?v=rarity-release-1';

// 専用制作装備の固定効果を日本語で表示する
const LABELS = {
  HP: 'HP', MP:'MP', ALL_STATUS_RES:'全状態異常耐性', STR: 'STR', DEX: 'DEX', MAG: 'MAG', DEF: 'DEF', RES: 'RES', SPD: 'SPD', LUK: 'LUK',
  HIT:'命中率', RES_PIERCE:'敵RES無視', NORMAL_DMG:'通常攻撃の威力', WEAPON_SKILL_DMG:'武器技能の威力',
  MAGIC_DMG:'攻撃魔法の威力', SHIELD_POWER:'防護の耐久値', HEAL_RECEIVED:'回復魔法を受けたときの回復量',
  CRT: '会心率', EVA: '回避率', STATUS_RES: '状態異常耐性', FIRST_SPD: '先制速度',
  CRIT_DMG: '会心ダメージ', WEAK_DMG: '弱点ダメージ', VS_DEBUFFED: '弱体・状態異常への特効',
  DOT_POWER: '継続ダメージ強化', STATUS_RATE: '状態異常付与率',
  PHYS_CUT: '物理ダメージ軽減', MAGIC_CUT: '魔法ダメージ軽減',
  HEAL_POWER: '回復効果', PARTY_BUFF_POWER: '全体強化効果',
  DEF_PIERCE: '敵DEF無視', MP_SAVE: 'スキルMP節約',
  LIFESTEAL: 'HP吸収', EXTRA_HIT: '追撃率', COUNTER: '反撃率',
  MP_ON_HIT: '正解通常攻撃時MP回復', DROP: '素材入手補正', EXP: '経験値補正', FLEE: '逃走率',
  FIRST_HIT: '初撃ダメージ', NORMAL_SKILL: '通常攻撃後の技能ダメージ',
  EVA_COUNTER: '物理回避時反撃率', CRIT_MP: '正解会心時MP回復',
  ATTACK_HEAL: '攻撃時の味方回復', OVERHEAL_SHIELD: '余剰回復の障壁化', BOUNTY_CHANCE: '賞金首の遭遇率',
  ENDURE: '戦闘中一度だけ致命傷に耐える', REGEN: '毎巡のHP回復', NORMAL_ALL: '通常攻撃の全体化',
};
const PERCENTS = new Set([
  'HIT','RES_PIERCE','NORMAL_DMG','WEAPON_SKILL_DMG','MAGIC_DMG','SHIELD_POWER','HEAL_RECEIVED',
  'CRT', 'EVA', 'STATUS_RES', 'ALL_STATUS_RES', 'FIRST_SPD', 'CRIT_DMG', 'WEAK_DMG', 'VS_DEBUFFED',
  'PHYS_CUT', 'MAGIC_CUT', 'HEAL_POWER', 'PARTY_BUFF_POWER', 'DEF_PIERCE', 'MP_SAVE',
  'LIFESTEAL', 'EXTRA_HIT', 'COUNTER', 'MP_ON_HIT', 'DROP', 'EXP', 'FLEE', 'DOT_POWER', 'STATUS_RATE', 'BOUNTY_CHANCE',
  'FIRST_HIT', 'NORMAL_SKILL', 'EVA_COUNTER', 'CRIT_MP', 'ATTACK_HEAL', 'OVERHEAL_SHIELD', 'REGEN', 'NORMAL_ALL',
]);
/** 固定効果・ランダム効果・エンチャントで共通の日本語表記。 */
export function effectLabel(data, key, {v4=false}={}) {
  if (key.startsWith('STATUS_ON_HIT:')) return `${v4?'攻撃スキルで':'通常攻撃で'}${data.statusEffects?.get(key.slice(14))?.name ?? key.slice(14)}`;
  if (key.startsWith('VS_STATUS:')) {
    const id = key.slice(10);
    return `${id === 'statdown' ? '能力ダウン' : AFFIX_V4_GROUP_NAMES[id]??data.statusEffects?.get(id)?.name ?? id}状態への特効`;
  }
  if (key.startsWith('STATUS_RATE:')) return `${data.statusEffects?.get(key.slice(12))?.name ?? key.slice(12)}付与率`;
  if (key.startsWith('STATUS_RES:')) return `${AFFIX_V4_GROUP_NAMES[key.slice(11)]??data.statusEffects?.get(key.slice(11))?.name ?? key.slice(11)}耐性`;
  if (key.startsWith('DOT_POWER:')) return `${data.statusEffects?.get(key.slice(10))?.name ?? key.slice(10)}の継続ダメージ`;
  if (key.startsWith('TYPE_RES:')) {
    const id = key.slice(9);
    return `${data.monsterTypes?.get(id)?.name ?? id}耐性`;
  }
  if (key.startsWith('特効:') || key.startsWith('TYPE_BONUS:')) {
    const id = key.slice(key.indexOf(':') + 1);
    return `${data.monsterTypes?.get(id)?.name ?? id}特効`;
  }
  if (key.startsWith('ELEM_RES:') || key.startsWith('ELEMENT:') || key.startsWith('ELEM_DMG:')) {
    const id = key.slice(key.indexOf(':') + 1);
    return `${data.elements?.get(id)?.name ?? id}${key.startsWith('ELEM_RES:') ? '耐性' : key.startsWith('ELEM_DMG:') ? '属性攻撃ダメージ' : '属性追加'}`;
  }
  return LABELS[key] ?? key;
}
export const equipmentPercentDisplay = value => Math.round(value * 10) / 10;

export function effectDisplay(data, key, value, { intrinsic = false, v4=false } = {}) {
  const label = effectLabel(data, key,{v4});
  if(v4&&key.startsWith('ELEMENT:'))return {label,amount:`+${equipmentPercentDisplay(value)}%`};
  if (key.startsWith('ELEMENT:') || key === 'ENDURE') return { label };
  if (intrinsic && key.startsWith('ELEM_RES:')) {
    const id = key.slice('ELEM_RES:'.length);
    const element = data.elements?.get(id)?.name ?? id;
    return { label: `${element}ダメージ`, amount: `${value >= 0 ? '−' : '＋'}${equipmentPercentDisplay(Math.abs(value))}%`, separator: '' };
  }
  const amount = equipmentPercentDisplay(equipmentEffectValue(key, value));
  if (key === 'CRIT_MP') return { label, amount: `最大MPの${amount}%`, separator: '：',
    note: '正解して会心が命中した時。一行動に一回・技能は支払MPまで' };
  if (key === 'ATTACK_HEAL') return { label, amount: `実ダメージの${amount}%`, separator: '：',
    note: '正解時、最も傷ついた生存中の味方一人。一行動に一回' };
  if (key === 'OVERHEAL_SHIELD') return { label, amount: `余剰回復量の${amount}%`, separator: '：',
    note: '通常の単体・全体回復技能で正解時。付与巡と続く2巡・対象の最大HP20%まで・重ねても加算しない' };
  const note = key === 'FIRST_HIT'  ? '戦闘で最初の攻撃行動'
    : key === 'NORMAL_SKILL' ? '正解して通常攻撃が命中した後、次の行動が攻撃技能なら有効。他の行動で解除'
    : key === 'EVA_COUNTER' ? '物理攻撃を回避した時・一巡に一回まで'
    : key.startsWith('TYPE_RES:') ? `該当種族からの直接ダメージを軽減。合計上限${v4?40:data.affixV2.registry.get(key).cap}%・複数種族は最大値・属性耐性と乗算`
    : key.startsWith('VS_STATUS:') ? `直接ダメージ${['sleep', 'freeze'].includes(key.slice(10)) ? '・状態解除前に判定' : ''}`
    : '';
  const percentage = PERCENTS.has(key) || key.startsWith('STATUS_ON_HIT:') || key.startsWith('特効:')
    || key.startsWith('TYPE_BONUS:') || key.startsWith('TYPE_RES:') || key.startsWith('ELEM_RES:') || key.startsWith('VS_STATUS:')
    || key.startsWith('ELEM_DMG:') || key.startsWith('STATUS_RATE:') || key.startsWith('STATUS_RES:')
    || key.startsWith('DOT_POWER:');
  const unit = key === 'HIT' ? 'ポイント' : percentage ? '%' : '';
  return { label, amount: `${amount >= 0 ? '+' : ''}${amount}${unit}`, note };
}

function effectText({ label, amount, separator = ' ', note }) {
  return label + (amount ? separator + amount : '') + (note ? `（${note}）` : '');
}

export function describeEffect(data, key, value) {
  return effectText(effectDisplay(data, key, value));
}

export function fixedEffectDisplays(data, def) {
  const effects = Object.entries(def?.fixedEffects ?? {}).map(([key, value]) => effectDisplay(data, key, value));
  if (def?.addedElement) effects.unshift(effectDisplay(data, 'ELEMENT:' + def.addedElement));
  return effects;
}

export function describeFixedEffects(data, def) {
  return fixedEffectDisplays(data, def).map(effectText).join(' ／ ');
}

/** 確定相性はエンチャント候補・個体の抽選効果と混ぜない。 */
export function intrinsicEffectDisplays(data, def) {
  return Object.entries(def?.intrinsicEffects ?? {}).map(([key, value]) => effectDisplay(data, key, value, { intrinsic: true }));
}

export function describeIntrinsicEffects(data, def) {
  return intrinsicEffectDisplays(data, def).map(effectText).join(' ／ ');
}

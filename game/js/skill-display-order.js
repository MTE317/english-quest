// 習得標準順と効果分類を一か所で管理する。表示用途のみ。習得・セット順・戦闘データは変更しない。
import { skillCategory, skillLoadoutKind } from './ui/skill-presentation.js?v=enemy-redesign-runtime-3';
import { skillSummary } from './skill-effects.js?v=skill-copy-2-skill-fixed-1';
import { design, resolveF2 } from './f2.js';
import { targetKind } from './battle.js?v=enemy-redesign-runtime-3-skill-fixed-1';
import { categoryOverrides, orderOverrides } from './skill-display-overrides.js?v=skill-order-1';

const activeCategories = ['攻撃', '回復・治療', '防御・支援', '妨害・調査'];
const passiveCategories = ['能力強化', '攻撃強化', '防御・耐性', '回復・MP', '特殊・探索'];
const allCategories = [...activeCategories, ...passiveCategories];
const tabs = ['actions', 'passives', 'ultimate'];
const elements = ['slash', 'pierce', 'blunt', 'fire', 'ice', 'wind', 'earth', 'thunder', 'water', 'light', 'dark', 'none'];
const elementNames = ['斬撃', '刺突', '打撃', '炎', '氷', '風', '土', '雷', '水', '光', '闇', '無'];
const recovery = ['HP回復', '蘇生', '状態異常回復', 'MP回復'];
const disruption = ['能力低下', '状態異常付与', '特殊妨害・調査'];
const enemyScopes = ['単体', '複数', '全体'];
const friendlyScopes = ['自己', '味方単体', '味方複数', '味方全体', '特殊対象'];
const rank = (order, value) => {
  const i = order.indexOf(value);
  return i < 0 ? order.length : i;
};

function authoredSkill(data, skill) {
  return data.skills.get(skill.id) ?? skill;
}

// 必ず習得時の技能（Lv1）から分類。強化段階・装備中・現在の付与属性には依存しない。
export function skillEffectCategory(data, skill) {
  const base = authoredSkill(data, skill);
  if (categoryOverrides[base.id]) return categoryOverrides[base.id];
  if (base.kind === 'jump') return '攻撃';
  if (base.kind !== 'passive') return skillCategory({ ...base, isFinal: false });
  // 既存の汎用分類をフォールバックとし、現在の個別誤判定はIDで明示補正する。
  const text = base.name + skillSummary(data, resolveF2(base, 1), 1);
  if (/探索|獲得|ドロップ|逃走|報酬|宝箱|二刀流|調査/.test(text)) return '特殊・探索';
  if (/回復|消費MP|MP消費|蘇生|治療|吸収|節約/.test(text)) return '回復・MP';
  if (/耐性|軽減|被ダメ|受ける|防ぐ|防御|無効|護衛|守る|盾|被弾|減らす/.test(text)) return '防御・耐性';
  if (/ダメージ|威力|攻撃|与える|会心|与ダメ|特効|クリティカル/.test(text)) return '攻撃強化';
  if (base.effect?.mod || /HP|MP|STR|SPD|DEF|DEX|LUK|MND|MAG|RES|能力|素早さ|命中|回避/.test(text)) return '能力強化';
  return '特殊・探索';
}

// フィルターの選択肢も全職共通の分類順。現在表示可能な値だけを返す。
export function skillEffectCategories(categories) {
  return [...new Set(categories)].sort((a, b) =>
    rank(allCategories, a) - rank(allCategories, b));
}

// 固定12属性 → 武器依存 → 付与依存 → 属性選択/可変 → 固定複合（属性集合で比較）→ 可変複合 → 代理。
function attributeKey(base, skill) {
  const plan = design(base), effect = skill.effect ?? {}, rules = effect.rules ?? {};
  const fixed = orderOverrides[base.id]?.element;
  if (fixed) return [rank(elementNames, fixed)];
  if (plan?.type === '代理' || rules.proxy_attack) return [17];
  if (plan?.type === '付与対応' || rules.adaptive_enchant || base.id === 'V2-spellblade-A90') return [13];
  if (rules.sovereign?.combine) return [16];
  if (rules.choose_element || effect.choose_element || rules.choose_mode || effect.element === 'best'
    || rules.support_refresh?.releaseField || base.id === 'V2-sage-A90') return [14, 0];
  if (plan?.type === '武器依存') return [12];
  const native = [rules.industry?.elements, rules.sea_fixed, plan?.fixed, base.elements,
    effect.element ? [effect.element] : []].find(list => list?.length) ?? [];
  const keys = [...new Set([...native, ...(rules.secondary_element ? [rules.secondary_element] : [])])]
    .map(id => rank(elements, id)).sort((a, b) => a - b);
  if (keys.length === 1 && keys[0] < elements.length) return keys;
  if (keys.length > 1 && keys.every(key => key < elements.length)) return [15, ...keys];
  if (effect.base === 'weapon') return [12];
  // 未知の新規属性はUIを停止せず末尾へ。既存の技能分類テーブルには未分類なし。
  return [18];
}

function enemyScope(base, current, target) {
  const override = orderOverrides[base.id]?.scope;
  if (override) return override;
  if (base.id === 'V2-onmyoji-A90') return '複数';
  const e = current.effect ?? {};
  if (e.target_limit > 1 || e.select_targets || e.tgt === 'random') return '複数';
  if (e.tgt === 'all' || target === 'enemies') return '全体';
  // 単体への連撃・条件付きの追撃は複数対象扱いにしない。
  return '単体';
}
function friendlyScope(base, target) {
  if (base.id === 'V2-white_mage-A90') return '味方複数';
  return ({ self: '自己', ally: '味方単体', ko_ally: '味方単体', allies: '味方全体' })[target] ?? '特殊対象';
}

function orderKey(data, base) {
  const kind = skillLoadoutKind(base);
  const category = skillEffectCategory(data, base);
  const categoryRank = rank(kind === 'passives' ? passiveCategories : activeCategories, category);
  let group = [], scope = 0;
  if (kind !== 'passives') {
    const current = resolveF2(base, 1);
    const target = targetKind(data, { type: 'skill', skillId: base.id });
    const override = orderOverrides[base.id];
    if (category === '攻撃') {
      group = attributeKey(base, current);
      scope = rank(enemyScopes, enemyScope(base, current, target));
    } else if (category === '回復・治療') {
      const sub = override?.subtype ?? ({ heal: 'HP回復', heal_all: 'HP回復', revive: '蘇生',
        cure: '状態異常回復', cure_all: '状態異常回復', mp_give: 'MP回復' })[base.kind] ?? 'HP回復';
      group = [rank(recovery, sub)];
      scope = rank(friendlyScopes, friendlyScope(base, target));
    } else if (category === '防御・支援') {
      scope = rank(friendlyScopes, friendlyScope(base, target));
    } else if (category === '妨害・調査') {
      const sub = override?.subtype ?? ({ debuff: '能力低下', status: '状態異常付与' })[base.kind] ?? '特殊妨害・調査';
      group = [rank(disruption, sub)];
      scope = rank(enemyScopes, enemyScope(base, current, target));
    }
  }
  return { tab: rank(tabs, kind), category: categoryRank, group, scope,
    ap: base.apToLearn ?? Infinity, stage: base.stage ?? Infinity, id: base.id };
}

function compareSequence(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}
function compareOrder(a, b) {
  return a.tab - b.tab || a.category - b.category || compareSequence(a.group, b.group)
    || a.scope - b.scope || a.ap - b.ap || a.stage - b.stage || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

// 別の職に跨って分類を混ぜない。「全ジョブ」は現職→経験職の既存順。
// 比較鍵の算出は技能ごとに一回だけ。元配列や skill の定義は変更しない。
export function sortSkillLearning(data, skills, jobs) {
  const jobOrder = new Map(jobs.map((job, index) => [job, index]));
  return skills.map(skill => ({ skill, job: jobOrder.get(skill.job) ?? jobs.length, key: orderKey(data, authoredSkill(data, skill)) }))
    .sort((a, b) => a.job - b.job || compareOrder(a.key, b.key)).map(row => row.skill);
}

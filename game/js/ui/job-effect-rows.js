import { danceFinish, starChart, companionHp, machine, puppetGuard, ghostPower } from '../job-effect-values.js';
import { skillEffectMetrics } from './skill-upgrade.js?v=enemy-redesign-runtime-3';

// 共通の威力、消費、状態異常、能力補正などは skillDetails が表示する。
const shared = new Set([
  'm', 'accuracy', 'crt', 'defign', 'st.1', 'frac', 'counter.m', 'regen.m', 'first_spd',
  'condition_damage.0.rate', 'condition_cut.0.rate', 'endure.hp_frac', 'mp_save.0.rate', 'status_rate.0.rate',
  'next_damage.rate', // 次の攻撃強化はskillDetailsで表示。
  'rate', // 聖者の蘇生率は sovereign.revive と同じ。
]);

// 強化時に変わらない効果も含む。倍率・確率・加算ポイント・代償は別の単位で扱う。
const factors = {
  arcana_alternate: '符の切替時の倍率', 'arcana_prep.m': '次の召喚の倍率',
  arcana_low_heal: '瀕死の味方への回復倍率', blessed_multiplier: '加護中の倍率',
  attack_stance_multiplier: '攻めの構えでの倍率', stance_multiplier: '構え中の倍率',
  'stance.counter.m': '構えの反撃威力', 'discipline_party_barrier.m': '全体障壁の強さ',
  clone_followup: '分身の追撃威力', 'familiar.power': '使い魔の追撃威力',
  'garden.beastMultiplier': '獣化中の倍率', 'garden.seed.step': '回復ごとの加算倍率',
  horizon_pet_follow: '相棒の追撃威力', 'industry.prepare': '次の複合魔法の倍率',
  'legendFirst.afterPartyHeal': '攻撃後の全体回復量', 'legendFirst.allyLowMultiplier': '味方瀕死時の倍率',
  'legendFirst.criticalPartyMultiplier': '窮地での倍率', 'legendFirst.lowMultiplier': '味方瀕死時の倍率',
  'legendFirst.prepare': '次の武器攻撃の倍率', 'legendFirst.unactedMultiplier': '未行動の敵への倍率',
  prepare_next_jump: '次の跳躍の倍率', previous_support_multiplier: '支援後の倍率',
  sea_enchanted_power: '属性付与時の倍率', sea_opening_power: '初巡の倍率',
  sea_own_kill_power: '撃破後の倍率', 'sea_preparation.m': '次の攻撃の倍率',
  'skill_multiplier_when.m': '条件成立時の倍率', soul_aim: '次の射撃の倍率',
  'soul_cost.flat': '魂消費時の倍率', 'sovereign.alternating': '属性変更時の倍率',
  'sovereign.preceding': '連携時の倍率', 'sovereign.healLiving': '生存者の回復量',
  'stagecraft.afterFailure': '失敗後の倍率', 'stagecraft.insurance': '失敗時の最低倍率',
  'stagecraft.shield': '全体障壁の強さ', 'support_refresh.fieldMatchMultiplier': '場と一致時の倍率',
  tactics_evasion_counter: '回避時の反撃威力',
};
const points = new Set([
  'arcana_prevent.rate', 'arcana_resist.rate', 'enchant_guard.rate', 'garden.resist.rate',
  'industry.partyAccuracy', 'industry_magic_accuracy', 'legendFirst.accuracy', 'legendFirst.focus',
  'legendFirst.darkFireResist', 'next_accuracy.rate', 'sea_preparation.crit', 'sea_resist.rate',
  'f2Hit', 'f2Resist', 'soul_bounty_accuracy', 'soul_bounty_party_accuracy.rate', 'soul_dark_resist',
  'sovereign_passive.historyResist', 'sovereign_passive.revive', 'sovereign_passive.wardHp',
  'stagecraft_passive.gambleChance', 'stagecraft_passive.trickEvasion', 'stance.values.crt',
  'status_resist.rate', 'support_refresh.elementResist', 'support_refresh.entryRes.rate',
  'support_refresh.field.resist', 'support_refresh.fieldResist', 'support_refresh.statusResist',
  'support_refresh.values.eva', 'tactics_aim', 'tactics_gun_accuracy', 'tactics_status_crit',
  'tactics_target_edges.rate', 'tactics_unacted_crit',
]);
const amounts = {
  'blessing.break_heal': '加護消失時の回復量', blessing_break_heal: '加護消失時の回復量',
  'entry_barrier.rate': '開幕の障壁', heal_frac: 'HP回復量', landing_heal: '着地時の回復量',
  'legendFirst.revive': '蘇生時のHP', 'sovereign.revive': '蘇生時のHP',
  'sovereign.ward': '生存時のHP', 'sovereign_passive.selfWard': '生存時のHP',
  'stagecraft.hp': '召喚時の耐久', 'stagecraft.ultimatePuppet.hp': '召喚時の耐久',
  'support_refresh.cureHeal': '治療時の回復量', 'support_refresh.preventHeal': '予防時の回復量',
  'instant_lifesteal.cap': '吸収上限', 'mystic.healCapMaxHp': '吸収上限',
};
const absoluteRates = {
  'garden.debuff.rate': '弱体の基本成功率', 'industry.rate': '耐性低下の基本成功率',
  'instant_lifesteal.rate': '与ダメージのHP吸収率', 'legendFirst.drain': 'HP吸収率',
  lifesteal: 'HP吸収率', normal_lifesteal: '通常攻撃のHP吸収率', 'mystic.drainRate': 'HP吸収率',
  'stagecraft.gamble.chance': '賭けの基本成功率', 'stagecraft.gamble.cap': '成功率の上限',
  'stagecraft.lure.rate': '挑発の基本付与率', 'support_refresh.chance': '耐性低下の基本成功率',
  'tactics_designate.taunt': '挑発の基本付与率', tactics_gun_normal_paralysis: '麻痺の基本付与率',
  'legendFirst.doom': '死の宣告の基本付与率（ボス無効）',
};
// 軽減・弱体は対象となる数値にマイナス符号を付ける。
const reductions = {
  arcana_summon_cut: '被ダメージ',
  'garden_passive.beastCut': '獣化中の被ダメージ', 'garden_passive.healthyCut': '被ダメージ',
  'garden_passive.regenCut': '継続回復中の被ダメージ', 'guard_party_buff.values.cut': '受けの構えでの味方被ダメージ',
  horizon_forecast_cut: '被ダメージ', horizon_low_mp_save: '対象スキルの消費MP',
  horizon_party_mp_save: '全員の消費MP', horizon_pet_guard_cut: '護衛時の被ダメージ',
  'horizon_thrift.rate': '対象スキルの消費MP', 'industry.erosion': '敵の属性耐性',
  industry_machine_cost: '機械の耐久消費', industry_mark_cut: '被ダメージ', 'jump.cut': '着地後の被ダメージ',
  'legendFirst.cut': '被ダメージ', 'legendFirst.magicCut': '魔法被ダメージ',
  'legendFirst.sameCut': '連続使用時の被ダメージ', 'legendFirst.sameSave': '連続使用時の消費MP',
  refresh_familiar_cut: '被ダメージ', soul_bounty_cut: '被ダメージ',
  'sovereign.magicMp': '魔法の消費MP', 'sovereign.physicalCut': '物理被ダメージ',
  'sovereign_passive.magicMp': '魔法の消費MP', 'sovereign_passive.partyPhysicalCut': '味方の物理被ダメージ',
  'stagecraft.ultimatePuppet.guardCut': '防御型の被ダメージ', 'stagecraft_passive.puppetPhysicalCut': '人形の物理被ダメージ',
  'stance.values.cut': '被ダメージ', successful_heal_cut: '回復後の被ダメージ',
  'support_refresh.elementMp': '対象スキルの消費MP', 'support_refresh.erosion': '敵の属性耐性',
  'tactics_designate.cut': '標的からの被ダメージ', tactics_designated_cut: '標的からの被ダメージ',
  tactics_outside_cut: '被ダメージ', 'type_source_cut.rate': '対象種族からの被ダメージ',
};
const penalties = {
  arcana_magic_penalty: '直接攻撃魔法の威力', 'horizon_thrift.penalty': '攻撃・回復・支援効果',
  'legendFirst.activePenalty': '武器スキルの威力', refresh_accuracy_penalty: '命中率',
  'sovereign_passive.singlePenalty': '単一属性魔法の威力', 'stagecraft_passive.nonCriticalCut': '非会心ダメージ',
};
const surcharges = {
  'arcana_overcast.cost': '召喚の消費MP', 'legendFirst.form.mp': '魔法の消費MP',
  'legendFirst.paidSurcharge': '攻撃魔法の消費MP',
};
const extraLabels = {
  'after_weapon_buff.damage': '武器攻撃の威力', 'after_weapon_buff.values.str': '力',
  'familiar.damage': '魔法の威力', 'familiar.status': '状態異常付与率補正',
  'garden_passive.directDamage': '直接攻撃の威力', 'garden_passive.directHeal': '直接回復量',
  'garden_passive.openingSpeed': '初巡の素早さ', 'legendFirst.form.mag': '魔力',
  'legendFirst.anyRank': '連続使用1回の威力', 'legendFirst.sameRank': '連続使用1回の威力',
  'legendFirst.sameDamage': '連続使用1回のダメージ', 'soul_cost.each': '魂1個あたりの威力',
  'soul_ghost.bonus': '亡霊の威力', 'sovereign.formation': '味方の攻撃1回あたりの威力',
  'sovereign.ultimatePen': '味方の防御無視率', 'sovereign.ultimateRally': '味方の攻撃の威力',
  'sovereign_passive.healLow': '瀕死の味方への回復量', spend_anger_multiplier: '怒気1段階の威力',
  'stagecraft.ultimatePuppet.attack': '攻撃型の威力', 'stance.values.crt': '会心率',
  'support_refresh.field.rate': '場の属性ダメージ', 'support_refresh.field.resist': '場の属性耐性',
  'support_refresh.values.dmg': '攻撃の威力', tactics_aim: '命中・会心率',
  'tactics_designate.damage': '標的へのダメージ', 'tactics_order.speed': '全員の次巡の素早さ',
};

const maxMpRates = new Set([
  'industry_refund', 'soul_kill_mp', 'sovereign_passive.magicWeaponMp', 'sovereign_passive.paidMpRefund',
  'stagecraft_passive.failureMp',
]);

export function jobEffectRows(data, skill, { add, change, multiplier, percent }) {
  const e = skill.effect;
  if (!e.additional) return;
  const r = e.rules ?? {};
  for (const { key, value, label, unit, multiplier: scales } of skillEffectMetrics(skill)) {
    if (shared.has(key) || key.startsWith('mod.') || key.startsWith('buff.') ||
        key.startsWith('attack_after.') || key === 'weapon_counter_bonus' || key === 'horizon.rate') continue;
    const name = extraLabels[key] ?? label;
    if (key === 'selected_normal_crit') add(name, '+' + multiplier(value), 'gain');
    else if (key === 'arcana_prep.m' && r.arcana_prep.kind === 'prescription') {
      add(name, multiplier(value));
      add('治療できる異常の数', '+1種類', 'gain');
    } else if (factors[key] || scales) add(factors[key] ?? name, multiplier(value));
    else if (unit) add(name, key === 'arcana_cure.limit' && value >= 99 ? '対象すべて' : Math.floor(value) + unit);
    else if (amounts[key]) add(amounts[key], '最大HPの' + percent(value));
    else if (maxMpRates.has(key)) add(name, '最大MPの' + percent(value));
    else if (absoluteRates[key]) add(absoluteRates[key], percent(value));
    else if (penalties[key]) change(penalties[key], -value, key === 'refresh_accuracy_penalty' ? 'pt' : '%', true);
    else if (surcharges[key]) change(surcharges[key], value, '%', true);
    else if (reductions[key]) change(reductions[key], -value, key.endsWith('.erosion') ? 'pt' : '%');
    else if (key.startsWith('garden.debuff.values.')) change('敵の' + name.replace(/低下$/, ''), -value);
    else if (key === 'tactics_order.rate' && ['guard', 'partyGuard'].includes(r.tactics_order.type))
      change(r.tactics_order.type === 'guard' ? '次の被ダメージ' : '全員の被ダメージ', -value);
    else if (name) change(name.replace(/上昇$/, ''), value, points.has(key) ? 'pt' : '%', value < 0);
  }

  // 複数の数値を組み合わせる効果。表示する倍率は装備・敵の防御・戦闘中の補正を掛ける前の値。
  if (r.support_refresh?.danceFinish) {
    change('速さの舞の後・素早さ', danceFinish.speed);
    change('守りの舞の後・回避率', danceFinish.guard, 'pt');
    change('その他の舞の後・力', danceFinish.strength);
  }
  if (r.support_refresh?.prevent) add('状態異常を防ぐ回数', (data.basicJobRules.player_reactions?.prevention_charges ?? 1) + '回');
  if (r.horizon?.starUltimate) {
    add('全体攻撃の基礎威力', multiplier(starChart.attack));
    add('全体回復の基礎回復量', multiplier(starChart.heal));
  }
  if (r.horizon?.pet) add('相棒の基本耐久', '最大HPの' + percent(companionHp));
  if (r.industry?.deploy) {
    add('機械の基本耐久', '最大HPの' + percent(machine.hp));
    add('毎巡の基礎威力', multiplier(machine.volley));
  }
  if (r.stagecraft?.stance === 'guard' || r.stagecraft?.toggle) {
    change('防御型の人形の被ダメージ', -puppetGuard.cut);
    change('防御型の人形の攻撃威力', puppetGuard.damage - 1, '%', true);
  }
  if (r.soul_ghost) add('亡霊の基礎追撃威力', multiplier(ghostPower));
  if (r.hp_cost || r.voluntary_weapon_hp_power?.cost)
    add('HP消費', '最大HPの' + percent(r.hp_cost ?? r.voluntary_weapon_hp_power.cost), 'loss');
  if (r.after_weapon_buff?.values?.cut) change('被ダメージ', -r.after_weapon_buff.values.cut, '%', true);
  if (r.anger) change('怒気' + r.anger.max + '段階の威力', r.anger.damage * r.anger.max);
  if (r.clones) add('分身の上限', r.clones.max + '回');
  if (r.familiar) add('追撃の上限', r.familiar.charges + '回');
  for (const step of r.sea_hp_power ?? [])
    add('敵HP' + percent(step.threshold) + '以下の倍率', multiplier(step.m));
  if (r.garden?.seed) add('回復量増加の上限', r.garden.seed.extensions + '回');
  if (r.garden?.regen) add('基本回復回数', r.garden.regen.turns + '回');
  if (r.soul_cost) {
    const { require = 0, max } = r.soul_cost;
    add('魂の消費', (require === max ? max : require + '〜' + max) + '個');
  }
  if (r.soul_gain_attack || r.soul_on_kill) add('魂の獲得', (r.soul_gain_attack ?? r.soul_on_kill) + '個');
  if (r.horizon?.rate) {
    const { mp, rate } = r.horizon;
    if (mp === 'ticket' || mp === 'discount') change(mp === 'ticket' ? '次の消費MP' : '対象の消費MP', -rate);
    else add(mp === 'transfer' ? '譲渡上限' : 'MP補給量', '対象の最大MPの' + percent(rate));
  }
  const stage = r.stagecraft;
  if (stage?.gamble) {
    add('成功時の基礎威力', multiplier(e.m * stage.gamble.win));
    add('失敗時の基礎威力', multiplier(e.m * stage.gamble.fail));
  }
  if (r.stagecraft_passive?.rescue) add('自動護衛の条件', 'HP' + percent(r.stagecraft_passive.rescue) + '以下');
  for (const status of stage?.statusAll ?? (r.garden?.status ? [r.garden.status] : []))
    add(data.statusEffects.get(status.id).name + 'の基本付与率', percent(status.rate) + '・' + status.turns + '行動');
  if (r.industry?.cost) add('機械の耐久消費', '最大耐久の' + percent(r.industry.cost), 'loss');
  if (r.industry?.repairHit) add('命中時の耐久回復', '最大耐久の' + percent(r.industry.repairHit));
  if (r.sovereign?.formation) change('連携時の威力（最大）', r.sovereign.formation * r.sovereign.limit);
}

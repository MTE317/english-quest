import { DEX_COMBAT, memberCombatGeneration } from './combat-rulebook.js?v=individual-weapon-rules-1';

const rate = x => Number.isFinite(x) && x >= 0 && x <= 1;
const MODES = new Set(['dexTrap', 'dexAttack', 'copyBuff', 'stanceUp', 'stanceDown',
  'dexPassive', 'copyAfterBuff', 'shareDex']);
const GROUPS = ['ultimate_changes', 'passive_changes', 'dex_passive_changes', 'resource_changes', 'dexChanges', 'basic_changes', 'additional_changes'];
const percentage = x => `${Math.round(x * 1000) / 10}%`;
const record = value => value != null && typeof value === 'object' && !Array.isArray(value);

export function installSkillRulebook(data, config) {
  if (!config) return;
  if (config.version !== 1) throw Error('技能の調整設定の版が不正です');
  const table = new Map();
  for (const group of GROUPS) for (const [id, definition] of Object.entries(config[group] ?? {})) {
    const base = data.skills.get(id);
    const max = 1 + (base?.effect.levels?.length ?? 0);
    if (!base || !definition) throw Error(`調整先の技能が存在しません: ${id}`);
    const { mods_by_level: mods, weapons, effect_merge: patch, recovery_max_mp_rates: recovery,
      effects_by_level: levels, base_mp: mp, mp_by_level: mpLevels } = definition;
    if ((group === 'ultimate_changes' && (!base.isFinal || !patch))
      || ((group === 'passive_changes' || group === 'dex_passive_changes') &&
        (base.kind !== 'passive' || !Array.isArray(mods) || mods.length !== max || mods.some(m => !m || !Object.values(m).every(rate))))
      || (weapons && (!Array.isArray(weapons) || !weapons.length || weapons.some(id => !data.weaponTypes.has(id))))
      || (group === 'resource_changes' && (definition.base_mp !== 0 || definition.correct_only !== true
        || !Array.isArray(recovery) || recovery.length !== max || !recovery.every(rate)))
      || (group === 'dexChanges' && !MODES.has(definition.mode))) {
      throw Error(`技能調整の値が不正です: ${id}`);
    }
    if (group === 'basic_changes') {
      if (base.isFinal || data.jobsById.get(base.job)?.tier !== 'base'
        || (mp != null && (!Number.isInteger(mp) || mp < 0))
        || (patch != null && !record(patch))
        || (levels != null && (!Array.isArray(levels) || levels.length !== max || levels.some(effect => !record(effect))))
        || (patch == null && levels == null)) throw Error(`基本技能の調整値が不正です: ${id}`);
      table.set(id, { ...table.get(id), basic: definition });
    } else if (group === 'additional_changes') {
      if (!['additional', 'legendary'].includes(data.jobsById.get(base.job)?.tier)
        || (mp != null && (!Number.isInteger(mp) || mp < 0))
        || (patch != null && !record(patch))
        || (levels != null && (!Array.isArray(levels) || levels.length !== max || levels.some(effect => !record(effect))))
        || (mpLevels != null && (!Array.isArray(mpLevels) || mpLevels.length !== max || mpLevels.some(value=>!Number.isInteger(value)||value<0)))
        || (mp == null && mpLevels == null && patch == null && levels == null)) throw Error(`追加職の技能調整値が不正です: ${id}`);
      table.set(id, { ...table.get(id), additional: definition });
    } else table.set(id, { ...table.get(id), ...definition });
  }
  data.skillRulebook = table;
}

function mergePatch(original, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const out = { ...original };
  for (const [key, value] of Object.entries(patch)) out[key] = mergePatch(out[key], value);
  return out;
}

function ultimateDescription(skill, effect, patch) {
  let text = effect.description ?? '';
  if (patch.m != null && skill.effect.m != null) {
    const old = skill.effect.m;
    const oldNumber = Number.isInteger(old) ? `${old}(?:\\.0+)?` : `${String(old).replace('.', '\\.')}0*`;
    text = text.replace(new RegExp(`(?<![\\d.])${oldNumber}倍`), `${effect.m.toFixed(2)}倍`);
  }
  const after = effect.rules?.attack_after;
  if (skill.id === 'warrior_U01') text = text.replace('45%を無視', `${percentage(effect.defign)}を無視`)
    .replace('DEFを30%', `DEFを${percentage(after.debuff.def)}`).replace('次の3行動', `次の${after.turns}行動`);
  if (skill.id === 'berserker_U01') text = text.replace('45%強化', `${percentage(effect.rules.after_weapon_buff.damage)}強化`);
  if (skill.id === 'warrior_monk_U01') text = text.replace('直接被害30%', `直接被害${percentage(effect.rules.before_party_buff.values.cut)}`);
  if (skill.id === 'executioner_U01') text = text.replace('追撃1.50倍', `追撃${effect.rules.kill_followup.m.toFixed(2)}倍`);
  if (skill.id === 'knight_U01') text = text.replace('55%軽減', `${percentage(effect.buff.cut)}軽減`);
  if (skill.id === 'bard_U01') text = text.replace('45%強化', `${percentage(effect.buff.dmg)}強化`).replace('25%軽減', `${percentage(effect.buff.cut)}軽減`);
  if (skill.id === 'hunter_U01') text = text.replace('45%強化', `${percentage(effect.rules.party_target_damage.rate)}強化`);
  return text;
}

function withDexMode(effect, mode) {
  const rules = effect.rules ?? {};
  switch (mode) {
    case 'dexTrap': return { ...effect, reference:'DEX・武器威力なしの刺突攻撃。対象DEFで軽減。',
      rules:{ ...rules, trap:{...rules.trap, base:'dex'} }, description:effect.description?.replaceAll('STR','DEX') };
    case 'dexAttack': return { ...effect, base:'dex', reference:effect.reference?.replaceAll('STR','DEX'), description:effect.description?.replaceAll('STR','DEX') };
    case 'dexPassive': {
      const { str, ...mod } = effect.mod ?? {};
      return { ...effect, mod:{...mod,dex:str}, description:effect.description?.replaceAll('STR','DEX') };
    }
    case 'copyBuff': return { ...effect, buff:{...effect.buff,dex:effect.buff.str},
      description:effect.description?.replace('STR','STR・DEX') };
    case 'stanceUp':
    case 'stanceDown': {
      const values = rules.stance.values, source = mode === 'stanceUp' ? 'str' : 'down:str', target = mode === 'stanceUp' ? 'dex' : 'down:dex';
      return { ...effect, rules:{...rules,stance:{...rules.stance,values:{ ...values,[target]:values[source] }}},
        description:effect.description?.replace('STR','STR・DEX') };
    }
    case 'copyAfterBuff': return { ...effect, rules:{ ...rules, after_party_buff:{ ...rules.after_party_buff,
      values:{...rules.after_party_buff.values,dex:rules.after_party_buff.values.str} } },
      description:effect.description?.replace('STR','STR・DEX') };
    case 'shareDex': return { ...effect, rules:{ ...rules,share_dex:true }, description:effect.description?.replace('STR','STR・DEX') };
    default: return effect;
  }
}

/** レベル解決後の効果から変更対象だけを書き換える。旧セーブ用のマスターを変えない。 */
export function retuneSkill(data, member, skill, level, generation = memberCombatGeneration(data, member)) {
  const change = generation === DEX_COMBAT ? data.skillRulebook?.get(skill.id) : null;
  if (!change) return skill;
  const retuned = tunedSkill(skill, level, change);
  if (!change.additional) return retuned;
  const { effect_merge: common, effects_by_level: levels, base_mp: mp, mp_by_level: mpLevels } = change.additional;
  const resolved = mergePatch(retuned.effect, common ?? {});
  return { ...retuned, mp: mpLevels?.[level - 1] ?? mp ?? retuned.mp,
    effect: { ...mergePatch(resolved, levels?.[level - 1] ?? {}), retuned: true } };
}

function tunedSkill(skill, level, change) {
  if (change.basic) {
    const { effect_merge: common, effects_by_level: levels, base_mp: mp } = change.basic;
    const resolved = mergePatch(skill.effect, common ?? {});
    const effect = mergePatch(resolved, levels?.[level - 1] ?? {});
    return { ...skill, mp: mp ?? skill.mp, effect: { ...effect, retuned: true } };
  }
  let effect = skill.effect;
  if (change.effect_merge) {
    effect = mergePatch(effect, change.effect_merge);
    effect.description = ultimateDescription(skill, effect, change.effect_merge);
  }
  if (change.mods_by_level) {
    const mod = { ...effect.mod, ...change.mods_by_level[level - 1] };
    if (change.weapons) effect = { ...effect, weapons:[...change.weapons] };
    const names = { str:'STR', dex:'DEX', hp:'最大HP', def:'DEF' };
    effect = { ...effect, mod, description:Object.entries(mod).filter(([,value])=>value > 0)
      .map(([key,value])=>`${names[key] ?? key}＋${percentage(value)}`).join('、') + '。' };
  }
  if (change.mode) effect = withDexMode(effect, change.mode);
  if (change.recovery_max_mp_rates) {
    const recovery = change.recovery_max_mp_rates[level - 1];
    return { ...skill, mp:change.base_mp, effect:{ ...effect, rules:{ ...effect.rules, correct_mp_recovery:recovery },
      retuned:true, description:`MP消費なし。正解時に最大MPの${percentage(recovery)}を回復（端数切り上げ）。`
        + (change.preserve_memory ? '術式記憶を維持します。' : '次の本人1行動の命中率＋5ポイント。極意の連続は途切れます。') } };
  }
  return { ...skill, effect:{...effect,retuned:true} };
}

export function skillRestRecovery(member, maximum, skill, correct) {
  const recovery = skill.effect.rules?.correct_mp_recovery;
  return correct && recovery > 0 ? Math.max(0, Math.min(maximum - member.mp, Math.ceil(maximum * recovery))) : 0;
}

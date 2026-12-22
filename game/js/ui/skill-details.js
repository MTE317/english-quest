import {design} from '../f2.js';
import { jobEffectRows } from './job-effect-rows.js';
import { el } from '../dom.js?v=skill-growth-2';
import { effectiveSkill, learnedSkillLevel, skillWeaponBlock } from '../growth.js?v=ultimate-rarity-2';
import { skillMp } from '../battle.js?v=ultimate-rarity-2';
import { enemyStatusDuration, playerAuthoredRate, statusBaseRateFor } from '../status-balance.js';
import { describeSkillForUI, healingSkillReference } from '../skill-effects.js?v=skill-preview-1';
import { skillCategory, skillCostLabel, skillWeaponText } from './skill-presentation.js?v=ultimate-rarity-2';
import { skillIcon } from './skill-icons.js?v=ultimate-rarity-2';

const stats = {
  luk: '運', mag: '魔力', crt: '会心率', crit_dmg: '会心ダメージ', counter_power: '反撃ダメージ',
  hp: '最大HP', mp: '最大MP', str: '力', def: '防御力', res: '魔法防御力',
  mnd: '精神力', spd: '素早さ', dex: '器用さ', healp: '回復量', eva: '回避率', accuracy: '命中率',
};
const percent = rate => Number((rate * 100).toFixed(3)) + '%';
const multiplier = value => Number(value.toFixed(5)) + '倍';

// 未習得なら習得直後、習得済みなら実際に発動する性能。強化画面のLv1比とは区別する。
export function skillDetails(data, member, skill) {
  const current = effectiveSkill(data, member, skill);
  const e = current.effect, r = e.rules ?? {};
  const rows = [];
  const add = (label, value, tone = '') => rows.push({ label, value: String(value), tone });
  function change(label, rate, unit = '%', cost = false) {
    if (!rate) return;
    const signed = (rate > 0 ? '+' : '') + Number((rate * 100).toFixed(3)) + unit;
    add(label, signed, cost ? 'loss' : 'gain');
  }
  function statChanges(values, prefix = '', debuff = false) {
    for (const [key, value] of Object.entries(values ?? {})) {
      if (key === 'cut') change('被ダメージ', -value);
      else if (key === 'pcut') change('物理被ダメージ', -value);
      else if (key === 'mcut') change('魔法被ダメージ', -value);
      else if (key === 'down:def') change('防御力', -value, '%', true);
      else if (stats[key]) change(prefix + stats[key], debuff ? -value : value,
        ['eva', 'accuracy', 'crt'].includes(key) ? 'pt' : '%', value < 0);
    }
  }
  if (e.m != null) {
    if (e.hits?.length > 1) {
      const total = e.hits.reduce((sum, part) => sum + part, 0);
      add('基礎威力（全段合計）', multiplier(e.m * total));
      add('連撃の内訳', e.hits.every(part => part === e.hits[0])
        ? multiplier(e.m * e.hits[0]) + ' × ' + e.hits.length + '回'
        : e.hits.map(part => multiplier(e.m * part)).join(' ＋ '));
    } else add(['heal','heal_all'].includes(skill.kind) ? '基礎回復量' : '基礎威力', multiplier(e.m));
  }
  if (skill.kind !== 'passive') {
    const mp = skillMp(data, member, skill);
    add('消費MP', mp);
    if (mp !== current.mp) add('補正前の消費MP', current.mp);
  }
  if (skill.isFinal) add('発動条件', '奥義ゲージ満タン');
  if (e.defign) add('防御無視率', percent(e.defign));
  change('会心率', e.crt, 'pt');
  change('命中率', e.accuracy, 'pt');
  statChanges(e.mod);
  statChanges(e.buff);
  statChanges(r.attack_self_buff?.values, '自分の');
  if (r.attack_after) {
    statChanges(r.attack_after.debuff, '敵の', true);
    add('弱体の基本成功率', percent(r.attack_after.rate));
  }
  const fear = r.garden?.beastFear?.rate ?? r.legendFirst?.fear ?? r.horizon_pet_fear;
  const status = fear ? { id:'fear', rate:fear, turns:r.garden?.beastFear?.turns ?? data.statusEffects.get('fear').turns }
    : e.st ? { id:e.st[0], rate:e.st[1], turns:e.status_turns }
    : r.normal_hit_status ?? (r.selected_normal_bleed && { id:'bleed', ...r.selected_normal_bleed });
  if (status) {
    const name = (r.garden?.beastFear ? '獣化時の' : '') + data.statusEffects.get(status.id).name;
    const rate = playerAuthoredRate(status.id, status.rate, current);
    add(name + 'の基本付与率', percent(rate));
    const adjusted = statusBaseRateFor(data, status.id, rate);
    if (adjusted !== rate) add('状態異常補正後（耐性なし）', percent(adjusted));
    if (status.turns) {
      const turns = enemyStatusDuration(status.id, false, false, status.turns);
      if (turns === status.turns) add('基本持続', turns + '行動');
      else {
        add('恐怖の持続（通常敵）', turns + '行動');
        add('恐怖の持続上限（ボス）', enemyStatusDuration(status.id, true, false, turns) + '行動');
      }
    }
  }
  for (const rule of r.status_rate ?? []) change(data.statusEffects.get(rule.statuses[0]).name + 'の付与率補正', rule.rate);
  for (const rule of r.condition_damage ?? []) change('条件成立時の与ダメージ', rule.rate);
  for (const rule of r.condition_target_crit ?? []) change('条件成立時の会心率', rule.rate, 'pt');
  for (const rule of r.condition_cut ?? []) change('被ダメージ', -rule.rate);
  for (const rule of r.mp_save ?? []) change('対象スキルの消費MP', -rule.rate);
  change('通常攻撃ダメージ', r.selected_normal_damage);
  change('初巡の素早さ', r.first_spd);
  change('弱点属性のダメージ', r.weak_attribute_damage);
  change('次の攻撃ダメージ', r.next_damage?.rate ?? r.encourage?.rate);
  change('標的へのダメージ', r.party_target_damage?.rate);
  change('魔法ダメージ', r.mp_boost?.damage);
  change('追加消費MP', r.mp_boost?.mp_ratio, '%', true);
  change('与ダメージ', -r.outgoing_damage_penalty, '%', true);
  if (r.tag_hp_cost) add('HP消費', '最大HPの' + percent(r.tag_hp_cost.rate), 'loss');
  if (r.normal_weak_mp) add('MP回復量', '最大MPの' + percent(r.normal_weak_mp));
  if (r.normal_follow_up) add('追撃威力', multiplier(r.normal_follow_up.multiplier));
  if (r.counter) add('反撃威力', multiplier(r.counter.m));
  if (r.covered_attack_bonus) add('護衛直後の基礎威力', multiplier(e.m + r.covered_attack_bonus));
  if (r.cover) add('かばう確率', percent(r.cover.rate));
  change('護衛時の被ダメージ', -r.cover_damage_cut);
  if (r.on_cover) {
    change('護衛1回ごとの防御力', r.on_cover.def);
    change('防御力（最大）', r.on_cover.def * r.on_cover.max);
  }
  if (r.endure) add('生存時のHP', '最大HPの' + percent(r.endure.hp_frac));
  if (r.combo) {
    change('連携1段階のダメージ', r.combo.step);
    change('連携ダメージ（最大）', r.combo.step * r.combo.max);
  }
  change('連携ダメージ（最大）', r.combo_finish);
  if (r.cure_limit) add('治療できる状態異常', r.cure_limit + '種類');
  if (e.frac) add('蘇生時のHP', '最大HPの' + percent(e.frac));
  if (r.regen) add('継続回復（1回分）', multiplier(r.regen.m));
  change('瀕死の味方への回復量', r.low_hp_healing?.rate);
  change('回復後の被ダメージ', -r.on_target_healing?.cut);
  if (r.cure_heal_frac) add('治療時の回復量', '最大HPの' + percent(r.cure_heal_frac));
  if (r.song_end) add('終曲の回復量', multiplier(r.song_end.heal));
  if (r.song_finale_heal) add('歌終了時の回復量', '最大HPの' + percent(r.song_finale_heal));
  if (r.song_extend) {
    add('歌の持続', '+' + r.song_extend + '巡', 'gain');
    add('歌の継続回復', '+' + r.song_extend + '回', 'gain');
  }
  change('歌の効果', r.song_power ?? r.instrument?.song ?? r.song_combo?.rate);
  change('継続回復量', r.regen_power);
  jobEffectRows(data, current, { add, change, multiplier, percent });
  const hasStatus = Boolean(status || r.garden?.status || r.stagecraft?.statusAll ||
    r.stagecraft?.lure || r.tactics_designate?.taunt || r.tactics_gun_normal_paralysis);
  let description = describeSkillForUI(data, current, learnedSkillLevel(member, skill) || 1);
  if (status?.id === 'fear') {
    // 汎用文にある補正前の持続を省き、上の通常敵・ボス別の数値に集約する。
    description = description.replace(/（(?:基本成功率[\d.]+%、)?\d+行動）|\d+行動の間有効。/g, '');
  }
  const plan=design(current);
  if(plan?.fav)add('得意武器',plan.fav.join('・')+(plan.fav.includes('全種')?'':' 100% ／ その他 90%'));
  if(plan?.type)add('属性の扱い',plan.type+(plan.fixed?'・'+plan.fixed.map(el=>data.elements.get(el)?.name??el).join('／'):''));
  if(r.f2Rescue||r.f2SelfShield!=null)add('発動時の障壁','最大HPの'+Math.round(100*(r.f2RescueShield??r.f2SelfShield))+'%');
  return { rows, status: hasStatus, description, reference: healingSkillReference(data, current) };
}

export function openSkillDetails(data, member, skill, opener) {
  const heading = [data.jobsById.get(skill.job).name, skillCategory(skill), skillCostLabel(skill),
    learnedSkillLevel(member, skill) ? '習得済み' : '未習得・習得時の性能'];
  const { rows, status, description, reference } = skillDetails(data, member, skill);
  const equipment = skillWeaponText(data, skill);
  const blocked = skillWeaponBlock(data, member, skill);
  const dialog = el('dialog', { class: 'skill-details', 'aria-labelledby': 'skill-details-title' },
    el('header', {}, skillIcon(data, skill, member),
      el('div', {}, el('h2', { id: 'skill-details-title' }, skill.name),
        el('p', { class: 'small muted' }, heading.join('・'))),
      el('button', { type: 'button', autofocus: true, onclick: () => dialog.close() }, '閉じる')),
    el('div', { class: 'skill-details-body' },
      el('p', {}, description),
      rows.length ? el('dl', { class: 'skill-details-values' }, rows.map(row =>
        [el('dt', {}, row.label), el('dd', { class: row.tone }, row.value)])) : null,
      status ? el('p', { class: 'small muted' }, '実際の付与率や持続は、敵の耐性や種類などで変わります。') : null,
      reference ? el('p', { class: 'small muted' }, reference) : null,
      equipment !== '条件なし' ? el('p', { class: 'small muted' }, '装備条件：' + equipment) : null,
      blocked ? el('p', { class: 'small error' }, '現在の装備では発動できません。') : null));
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    opener.focus({ preventScroll: true });
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

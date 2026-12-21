import { el, render } from '../dom.js?v=skill-growth-2';
import { effectiveSkill, learnedSkillLevel, skillMaxLevel, skillWeaponBlock } from '../growth.js?v=ultimate-rarity-2';
import { skillMp } from '../battle.js?v=ultimate-rarity-2';
import { describeSkillForUI, healingSkillReference } from '../skill-effects.js?v=skill-preview-1';
import { skillCategory, skillCostLabel, skillWeaponText, prerequisiteText } from './skill-presentation.js?v=ultimate-rarity-2';
import { skillIcon } from './skill-icons.js?v=ultimate-rarity-2';
import { skillPerformanceRows, skillUpgradeView } from './skill-upgrade.js?v=skill-details-1';

// 未習得でも各Lvの消費MPと強化差分を同じ計算で確認できるよう、表示専用のコピーを使う。
export function skillDetailAtLevel(data, member, skill, level) {
  const preview = { ...member, learned: [...new Set([...member.learned, skill.id])],
    skillLevels: { ...member.skillLevels, [skill.id]: level } };
  const current = effectiveSkill(data, preview, skill);
  return {
    preview, description: describeSkillForUI(data, current, level),
    reference: healingSkillReference(data, current),
    rows: skillPerformanceRows(current),
    mp: skill.kind === 'passive' ? null : skillMp(data, preview, skill),
    ap: level === 1 ? skill.apToLearn : skill.effect.levels[level - 2].ap,
  };
}

export function openSkillDetails(data, member, skill, opener) {
  const learned = learnedSkillLevel(member, skill), max = skillMaxLevel(skill);
  const heading = [data.jobsById.get(skill.job).name, skillCategory(skill), skillCostLabel(skill),
    learned ? max > 1 ? '現在Lv' + learned : '習得済み' : '未習得'];
  const prerequisite = prerequisiteText(data, member, skill);
  const equipment = skillWeaponText(data, skill);
  const blocked = skillWeaponBlock(data, member, skill);
  const content = el('div', { class: 'skill-details-content', 'aria-live': 'polite' });
  const buttons = max === 1 ? [] : Array.from({ length: max }, (_, i) =>
    el('button', { type: 'button', onclick: () => select(i + 1) }, 'Lv' + (i + 1)));

  function select(level) {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(level === i + 1)));
    const { preview, description, reference, rows, mp, ap } = skillDetailAtLevel(data, member, skill, level);
    const costs = [level === 1 ? '習得 AP ' + ap : 'Lv' + level + 'への強化 AP ' + ap];
    if (mp != null) costs.push('消費MP ' + mp);
    if (skill.isFinal) costs.push('ゲージ満タンで使用');
    render(content,
      el('div', { class: 'skill-details-costs' }, costs.map(text => el('span', {}, text))),
      el('p', {}, description),
      rows.length ? el('dl', { class: 'skill-details-values' }, rows.map(row =>
        [el('dt', {}, row.label), el('dd', {}, row.value)])) : null,
      skill.effect.st || skill.effect.rules?.normal_hit_status || skill.effect.rules?.selected_normal_bleed
        ? el('p', { class: 'small muted' }, '実際の付与率や持続は、敵の耐性や種類などで変わります。') : null,
      reference ? el('p', { class: 'small muted' }, reference) : null,
      level < max ? el('div', { class: 'skill-details-next' },
        el('p', { class: 'small muted' }, '次の強化に必要なAP ' + skill.effect.levels[level - 1].ap),
        skillUpgradeView(data, preview, skill))
        : el('p', { class: 'small muted' }, max === 1 ? '習得のみ（強化なし）' : '最大Lvです。'));
  }

  const dialog = el('dialog', { class: 'skill-details', 'aria-labelledby': 'skill-details-title' },
    el('header', {}, skillIcon(data, skill, member),
      el('div', {}, el('h2', { id: 'skill-details-title' }, skill.name),
        el('p', { class: 'small muted' }, heading.join('・'))),
      el('button', { type: 'button', autofocus: true, onclick: () => dialog.close() }, '閉じる')),
    el('div', { class: 'skill-details-body' },
      buttons.length ? el('div', { class: 'skill-details-levels', role: 'group', 'aria-label': '性能を確認するLv' }, buttons) : null,
      content,
      equipment !== '条件なし' ? el('p', { class: 'small muted' }, '装備条件：' + equipment) : null,
      blocked ? el('p', { class: 'small error' }, '現在の装備では発動できません。') : null,
      prerequisite !== 'なし' ? el('p', { class: 'small muted' }, '習得条件：' + prerequisite) : null));
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    opener.focus({ preventScroll: true });
  }, { once: true });
  select(learned || 1);
  document.body.append(dialog);
  dialog.showModal();
}

// 戦闘と同じ付与率を基準にした、通常時の状態異常のかかりやすさ。
import { allyStatusChance } from './battle.js?v=enemy-redesign-runtime-3-skill-fixed-1';
import { computeStats } from './character.js?v=enemy-redesign-runtime-3';

import { allyResistanceGrade as susceptibilityGrade } from './ally-resistance.js?v=ally-symbols-2';
export { ALLY_RESISTANCE as STATUS_SUSCEPTIBILITY } from './ally-resistance.js?v=ally-symbols-2';
export { susceptibilityGrade };

export function allyStatusSusceptibilities(data, game, index) {
  // 通常時の一覧。戦闘中の一時的な強化・弱体は含めない。
  const battle = {
    round: 1, partyBuffs: {},
    allies: game.party.map(member => ({ statuses: Object.fromEntries((member.persist ?? []).map(id => [id, {}])), buffs: {}, masterEffects: {} })),
  };
  const stats = computeStats(data, game.party[index]);
  return [...data.statusEffects.values()].map(status => {
    // 基礎付与率50%で倍率を求め、100%の上限で弱点が隠れるのを避ける。
    const multiplier = allyStatusChance(data, game, battle, index, status.id, .5, stats) * 2;
    return { id: status.id, name: status.name, multiplier, ...susceptibilityGrade(multiplier) };
  });
}

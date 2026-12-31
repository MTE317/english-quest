// 通常時の属性耐性。戦闘と同じ属性ダメージ補正を表示する。
import { allyElementMultiplier } from './battle.js?v=enemy-redesign-runtime-3-skill-fixed-1';

import { allyResistanceGrade as elementResistanceGrade } from './ally-resistance.js?v=ally-symbols-2';
export { ALLY_RESISTANCE as ELEMENT_RESISTANCE } from './ally-resistance.js?v=ally-symbols-2';
export { elementResistanceGrade };

export function allyElementResistances(data, game, index) {
  const battle = {
    round: 1, partyBuffs: {},
    allies: game.party.map(member => ({
      statuses: Object.fromEntries((member.persist ?? []).map(id => [id, {}])),
      buffs: {}, masterEffects: {},
    })),
  };
  return [...data.elements.values()].map(element => {
    const multiplier = allyElementMultiplier(data, game, battle, index, element.id, element.kind === '魔法');
    return { id: element.id, name: element.name, category: element.kind, multiplier, ...elementResistanceGrade(multiplier) };
  });
}

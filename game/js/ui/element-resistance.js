import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { allyElementResistances } from '../element-resistance.js?v=ally-grades-1';
import { resistanceGrid, resistanceLegend } from './ally-resistance.js';

export function elementResistancePanel(data, game, index) {
  const rows = allyElementResistances(data, game, index);
  const categories = [...new Set(rows.map(row => row.category))];
  return el('section', { class: 'panel element-resistance', 'aria-label': '属性耐性' },
    el('h3', {}, '属性耐性'),
    el('p', {class:'small muted'}, '各属性から受けるダメージの倍率です。'),
    resistanceLegend(),
    categories.map(category => el('div', {},
      el('h4', {}, category),
      resistanceGrid(rows.filter(row => row.category === category)))),
    el('p', {class:'small muted'}, '装備・パッシブ・仲間の常時支援を反映。防御力や物理・魔法ダメージ軽減、戦闘中の一時効果は含みません。'));
}

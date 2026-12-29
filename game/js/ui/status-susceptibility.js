import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { allyStatusSusceptibilities } from '../status-susceptibility.js?v=ally-grades-1';
import { resistanceGrid, resistanceLegend } from './ally-resistance.js';

export function statusSusceptibilityPanel(data, game, index) {
  const rows = allyStatusSusceptibilities(data, game, index);
  return el('section', { class: 'panel status-susceptibility', 'aria-label': '状態異常耐性' },
    el('h3', {}, '状態異常耐性'),
    el('p', {class:'small muted'}, '敵の技の付与率にかかる倍率です。付与率50%の技なら、×0.50で25%になります。'),
    resistanceLegend(),
    resistanceGrid(rows),
    el('p', {class:'small muted'}, '運・装備・パッシブ・宿の効果と仲間の常時支援を反映。戦闘中の一時効果は含みません。'));
}

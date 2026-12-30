import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { allyStatusSusceptibilities } from '../status-susceptibility.js?v=enemy-redesign-runtime-1';
import { resistanceGrid, resistanceLegend } from './ally-resistance.js?v=ally-symbols-2';

export function statusSusceptibilityPanel(data, game, index) {
  const rows = allyStatusSusceptibilities(data, game, index);
  return el('section', { class: 'panel status-susceptibility', 'aria-label': '状態異常耐性' },
    el('h3', {}, '状態異常耐性'),
    resistanceLegend(),
    resistanceGrid(rows),
    el('p', {class:'small muted'}, '運・装備・パッシブ・宿の効果と仲間の常時支援を反映。戦闘中の一時効果は含みません。'));
}

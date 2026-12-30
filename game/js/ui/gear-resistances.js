import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { allyElementResistances } from '../element-resistance.js?v=enemy-redesign-runtime-2';
import { allyStatusSusceptibilities } from '../status-susceptibility.js?v=enemy-redesign-runtime-2';
import { fixedLoadout } from '../fixed-equipment-combat.js?v=fixed-equipment-combat-v1';

import { resistanceValue } from '../ally-resistance.js?v=ally-symbols-2';
import { resistanceReading, resistanceLegend } from './ally-resistance.js?v=ally-symbols-2';

// Thresholds for the equipment-only annotation. The actual amounts and grades
// always come from the same capped calculations used on the ability screen.
const groups = [
  { key:'element', title:'属性ダメージ', read:allyElementResistances, gearCap:60, field:'element_resist_pp' },
  { key:'status', title:'状態異常の付与率', read:allyStatusSusceptibilities, gearCap:75, field:'status_resist_pp' },
];
function contributionChanged(before, after, field, id) {
  return Object.keys(after.rows).some(slot =>
    (after.rows[slot].fixed[field]?.[id] ?? 0) !== (before.rows[slot]?.fixed[field]?.[id] ?? 0));
}

// Use private party snapshots: evaluating passive skills can normalize loadouts.
// This also accounts for the loss of a shield when switching to a two-handed weapon.
export function compareResistances(data, game, before, after, afterGame=game) {
  const index = game.party.findIndex(m => m.id === before.id);
  if (index < 0 || before.id !== after.id) throw Error('耐性の比較対象が一致しません。');
  const snapshot = (member,source) => {
    if(source.party[index]?.id!==member.id)throw Error('耐性の比較対象が一致しません。');
    const party = structuredClone(source.party.map((m,i) => i === index ? member : m));
    return { game:{...source,party}, load:fixedLoadout(data,party[index]) };
  };
  const a = snapshot(before,game), b = snapshot(after,afterGame);
  const caps = data.balance.battle_formulas;
  return groups.map(({key,title,read,gearCap,field}) => {
    const previous = new Map(read(data,a.game,index).map(row => [row.id,row]));
    const rows = read(data,b.game,index).map(next => {
      const old = previous.get(next.id);
      const from = resistanceValue(old.multiplier), to = resistanceValue(next.multiplier);
      const changed = from.rate !== to.rate;
      const totalCap = key === 'element' ? caps.element_resist_cap : caps.status_resist_cap;
      const capped = next.multiplier <= 1 - totalCap + 1e-10;
      const gearCapped = b.load[key][next.id] >= gearCap;
      const limit = capped ? '上限到達' : gearCapped ? '装備上限到達' : '';
      // Keep blocked gains visible even though the two displayed values match.
      const blocked = !changed && !!limit && contributionChanged(a.load,b.load,field,next.id);
      return { id:next.id, label:next.id==='none'?'無属性':next.name, from, to, limit, changed, blocked,
        tone:!changed ? '' : next.multiplier < old.multiplier ? 'gain' : 'loss' };
    });
    return {key,title,rows};
  });
}

function resistanceTable(group, rows) {
  if (!rows.length) return null;
  // A single LUK change can affect every ailment. Coalesce identical outcomes.
  const lines = new Map();
  for (const r of rows) {
    const key = [r.from.rate,r.to.rate,r.limit].join('|');
    if (!lines.has(key)) lines.set(key,{...r,names:[]});
    lines.get(key).names.push(r.label);
  }
  return el('table',{class:'fg-resist fg-compare','data-resist':group.key},
    el('caption',{},group.title),
    el('thead',{},el('tr',{},[group.key==='element'?'属性':'状態異常','現在','変更後'].map(t=>el('th',{scope:'col'},t)))),
    el('tbody',{},[...lines.values()].map(r=>el('tr',{},
      el('th',{scope:'row'},r.names.join('・')),
      el('td',{},resistanceReading(r.from)),
      el('td',{class:r.tone},resistanceReading(r.to),r.limit && el('small',{class:'fg-limit'},r.limit))))));
}

export function resistancePanel(comparisons) {
  if (!comparisons?.length) return null;
  const visible = row => row.changed || row.blocked;
  const tables = comparisons.map(g=>resistanceTable(g,g.rows.filter(visible)));
  const hidden = comparisons.map(g=>resistanceTable(g,g.rows.filter(row=>!visible(row))));
  return el('section',{class:'fg-resistances','aria-label':'耐性の比較'},
    tables.some(Boolean) && el('h4',{},'耐性の変化'), tables,
    hidden.some(Boolean) && el('details',{},el('summary',{},'変化しない耐性を見る'),hidden),
    el('details',{},el('summary',{},'耐性記号の見方'),resistanceLegend({showThresholds:true})),
    el('p',{class:'small muted'},'通常時の値です。パッシブと仲間の常時支援を含み、戦闘中の一時効果は除きます。'));
}

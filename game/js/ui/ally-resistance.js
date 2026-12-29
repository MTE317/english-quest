import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { ALLY_RESISTANCE } from '../ally-resistance.js';

function mark(grade) {
  return grade.symbol && el('span', {class:'ally-mark status-grade-' + grade.kind, 'aria-hidden':'true'}, grade.symbol);
}

export function resistanceLegend({showThresholds = false} = {}) {
  return el('ul', {class:'ally-legend', 'aria-label':'耐性の目安'}, ALLY_RESISTANCE.map(grade =>
    el('li', {},
      el('strong', {}, mark(grade), grade.label, !showThresholds && !grade.symbol && '（無印）'),
      showThresholds && el('small', {}, grade.hint))));
}

export function resistanceReading(value) {
  const {label,rate,effect} = value;
  const description = [label,rate,effect].filter(Boolean).join('、');
  return el('span', {class:'ally-reading', title:description, 'aria-label':description},
    el('span', {class:'ally-rate'}, mark(value), rate),
    effect && el('small', {}, effect));
}

export function resistanceGrid(rows) {
  return el('dl', {class:'status-susceptibility-grid'}, rows.map(row =>
    el('div', {class:'status-susceptibility-item'},
      el('dt', {}, row.id === 'none' ? '無属性' : row.name),
      el('dd', {'aria-label':row.label}, mark(row)))));
}

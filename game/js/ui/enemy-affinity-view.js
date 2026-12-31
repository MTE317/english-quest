import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { STATUS_TIERS } from '../battle.js?v=enemy-redesign-runtime-3-skill-fixed-1';
import { catalogAffinityGroups } from '../monster-catalog-details.js?v=monster-disclosure-1';

// 図鑑・生息情報・戦闘中の敵詳細で、同じ順序と表記を使う。
export function affinityView(data, groups, complete, kind) {
  const rows = catalogAffinityGroups(groups, complete);
  if (!rows.length) return null;
  const status = kind === 'status';
  const rates = status ? STATUS_TIERS : {
    '★':2, '◎':data.balance.battle.weak, '〇':1, '△':data.balance.battle.resist, '×':0,
  };
  return el('div', {class:'enemy-affinities'},
    el('div', {class:'affinity-caption'}, status ? '付与率の基礎倍率' : '属性ダメージの基礎倍率'),
    rows.map(({key,symbol,label,names}) => el('div', {class:'affinity-row','data-affinity':key},
      el('strong', {}, symbol+' '+label),
      el('span', {class:'affinity-rate'}, rates[symbol]+'倍'),
      el('span', {class:'affinity-names'}, names.map(name=>el('span',{},name))))));
}

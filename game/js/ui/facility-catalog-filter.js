// Display-only filters shared by town facilities. Never use these results as
// the target set for a bulk transaction: the engine must quote that separately.
import { el } from '../dom.js?v=step9-debug-cleanup-1';

export function filterFacilityEntries(entries, filter = {}) {
  return entries.filter(entry => (!filter.star || String(entry.star) === String(filter.star))
    && (!filter.status || entry.status === filter.status));
}
export function facilityFilters(entries, filter, { label, statuses = [], onChange }) {
  const stars = [...new Set([...entries.map(e => e.star), Number(filter.star)].filter(n => Number.isInteger(n) && n > 0))].sort((a,b)=>a-b);
  const statusOptions = statuses.filter(([id]) => filter.status===id || entries.some(e => e.status === id));
  const select=(name, options, value, key)=>el('label',{},name,
    el('select',{'aria-label':label+'の'+name,onchange:e=>onChange({...filter,[key]:e.target.value},'select[aria-label="'+label+'の'+name+'"]')},
      options.map(([id,title])=>el('option',{value:id,selected:String(value??'')===String(id)},title))));
  if (!stars.length && !statusOptions.length) return null;
  return el('section',{class:'facility-filters','aria-label':label+'の絞り込み'},
    el('div',{class:'facility-selects'},
      stars.length?select('★',[['','全★'],...stars.map(n=>[String(n),'★'+n])],filter.star,'star'):null,
      statusOptions.length?select('状態',[['','すべて'],...statusOptions],filter.status,'status'):null),
    el('button',{type:'button',class:'facility-reset',onclick:()=>onChange({},'.facility-reset')},'絞り込み解除'));
}
export const FACILITY_STATUSES = [['stored','未保護'],['locked','保護中'],['equipped','装備中']];

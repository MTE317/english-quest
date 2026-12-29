// Catalogue filtering is deliberately display-only. Feed this helper only
// already disclosed names; unknown identities must be excluded by the caller.
import { el } from '../dom.js?v=step9-debug-cleanup-1';
export const normalCatalogName = text => String(text??'').normalize('NFKC').toLocaleLowerCase('ja').trim();
export function catalogNameMatches(name, query) {
  return !normalCatalogName(query)||normalCatalogName(name).includes(normalCatalogName(query));
}
export function catalogSearch(label, state, draw, reset) {
  const input=el('input',{type:'search','aria-label':label,value:state.query??'',placeholder:'名前で検索',
    oninput:e=>{if(!e.isComposing){state.query=e.target.value;draw();}},
    oncompositionend:e=>{state.query=e.target.value;draw();}});
  return el('div',{class:'catalog-search'},input,el('button',{type:'button',onclick:()=>{
    state.query='';input.value='';reset?.();draw();input.focus?.({preventScroll:true});
  }},'検索を解除'));
}

// Candidate data adapter (PR #957 + PR #959). No game state, storage or network access.
const normalize = x => String(x ?? '').normalize('NFKC').toLowerCase().trim();
const positive = n => Number.isSafeInteger(n)&&n>0;
import {stoneItems,stoneUnlockReasons} from '../ui7/stone-display-contract.mjs';
export function buildRecipeCatalog(spec, materialSpec) {
  const catalog=new Map(stoneItems(spec).map(x=>[x.id,x]));
  const rankRecipes=new Map(materialSpec.effect_rank_recipes.map(r=>[r.effect_id+'|'+r.rank,r]));
  const unique=new Map(materialSpec.material_catalog.map(x=>[x.id,x]));
  const source=new Map();
  for(const row of materialSpec.source_rows) {
    if(!source.has(row.material_id))source.set(row.material_id,[]);
    source.get(row.material_id).push(row);
  }
  const seen=new Set();
  const result=materialSpec.item_recipes.map(row=>{
    const item=catalog.get(row.item_id),group=item?.groupLabel;
    const recipe=rankRecipes.get(row.effect_id+'|'+row.rank);
    if(!item||!recipe||seen.has(row.item_id)||item.effectId!==row.effect_id||item.group!==row.group||item.rank!==row.rank||
       item.cost!==row.capacity_cost||item.minStar!==row.unlock_star||!Number.isSafeInteger(row.gold)||row.gold<0)throw Error('レシピのID・効果・等級・費用が不正です。');
    seen.add(row.item_id);
    const routes=JSON.parse(row.all_recipes_json);
    if(!Array.isArray(routes)||!routes.length||!routes.every(r=>Array.isArray(r)&&r.length&&r.every(x=>x.id&&positive(x.qty))&&new Set(r.map(x=>x.id)).size===r.length))throw Error('代替レシピの素材が不正です。');
    const mapped=routes.map(route=>route.map(({id,qty})=>{
      const material=unique.get(id);
      if(id===row.core)return {id,qty,name:recipe.rank_core_name,type:'core',locations:[]};
      if(id==='ms_imprint_'+row.imprint_family.replaceAll(':','_'))return {id,qty,name:recipe.imprint_name,type:'imprint',locations:[]};
      if(row.catalyst_id&&id===row.catalyst_id)return {id,qty,name:group.replace(/系$/,'')+'の触媒',type:'catalyst',locations:[]};
      if(!material)throw Error('未定義の素材があります。');
      return {id,qty,name:material.name,type:'unique',locations:source.get(id)??[]};
    }));
    return {...item,unlock:item.minStar,gold:row.gold,routes:mapped};
  });
  return result;
}
export function recipeQuote(item, routeIndex, state, amount=1) {
  if(!item||!Number.isInteger(routeIndex)||!Array.isArray(item.routes[routeIndex])||!positive(amount))throw Error('制作条件を選び直してください。');
  const cost=item.gold*amount;
  if(!Number.isSafeInteger(cost))throw Error('制作費が上限を超えています。');
  const materials=item.routes[routeIndex].map(m=>{
    const required=m.qty*amount;
    if(!positive(required))throw Error('必要数が上限を超えています。');
    const owned=state.materials[m.id]??0;
    if(!Number.isSafeInteger(owned)||owned<0)throw Error('素材の所持数が不正です。');
    return {...m,required,owned,missing:Math.max(0,required-owned)};
  });
  const reasons=stoneUnlockReasons(item,state);
  if(materials.some(m=>m.missing>0))reasons.push('素材不足');
  if(!Number.isSafeInteger(state.gold)||state.gold<0)throw Error('所持金が不正です。');
  if(state.gold<cost)reasons.push('所持金不足');
  if(state.readOnly)reasons.push('操作できない状態です');
  const output=state.owned?.[item.id]??0;
  if(!Number.isSafeInteger(output)||output<0)throw Error('完成品の所持数が不正です。');
  if(!Number.isSafeInteger(output+amount))reasons.push('完成品の所持数が上限を超えています');
  const possible=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER-output,item.gold===0?Number.MAX_SAFE_INTEGER:Math.floor(state.gold/item.gold),...materials.map(m=>Math.floor(m.owned/m.qty))));
  const maxAmount=reasons.some(r=>!['素材不足','所持金不足','完成品の所持数が上限を超えています'].includes(r))?0:possible;
  return {item,routeIndex,amount,cost,materials,reasons,maxAmount,available:reasons.length===0};
}
export function recipePage(items, filters, state, pageSize=24) {
  const q=normalize(filters.query),rank=filters.rank,group=filters.group,category=filters.category;
  const matching=items.filter(item=>(!q||normalize(item.name).includes(q))&&(!rank||item.rank===rank)&&(!group||item.group===group)&&(!category||item.category===category)
    &&(!filters.craftable||item.routes.some((_,i)=>recipeQuote(item,i,state).available)));
  const pages=Math.max(1,Math.ceil(matching.length/pageSize));
  const page=Math.min(pages-1,Math.max(0,Math.floor(Number(filters.page)||0)));
  return {total:items.length,matching:matching.length,pages,page,entries:matching.slice(page*pageSize,(page+1)*pageSize)};
}
// Only the caller may reveal source names. Own materials reveal the material name,
// but NEVER automatically reveal the enemy or location.
export function visibleMaterial(row, disclosure) {
  const locations=row.type==='unique'?row.locations.flatMap(loc=>{
    const site=disclosure.siteKnown(loc.dungeon_id)?loc.dungeon_name:null;
    const enemy=disclosure.enemyKnown(loc.enemy_id)?loc.enemy_name:null;
    return site&&enemy?[{site,enemy}]:[];
  }):[];
  const known=row.type!=='unique'||row.owned>0||disclosure.materialKnown(row.id)||locations.length>0;
  return {name:known?row.name:'未確認の固有素材',locations};
}
// Only for the private in-memory preview fixture; production must supply a fresh
// authoritative quote/transaction with save rollback. Re-quote before consuming.
export function craftFixture(item, route, state, expected) {
  const quote=recipeQuote(item,route,state,expected.amount);
  if(!quote.available||quote.cost!==expected.cost||quote.item.id!==expected.item.id||quote.routeIndex!==expected.routeIndex||
    JSON.stringify(quote.materials.map(m=>[m.id,m.required]))!==JSON.stringify(expected.materials.map(m=>[m.id,m.required])))return false;
  for(const m of quote.materials)state.materials[m.id]-=m.required;
  state.gold-=quote.cost;state.owned[item.id]=(state.owned[item.id]??0)+quote.amount;
  return true;
}

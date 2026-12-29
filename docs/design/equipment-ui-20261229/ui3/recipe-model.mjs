// Candidate data adapter (PR #957 + PR #959). No game state, storage or network access.
const normalize = x => String(x ?? '').normalize('NFKC').toLowerCase().trim();
const positive = n => Number.isSafeInteger(n)&&n>0;
const groupLabel=(spec,id)=>id==='all'?'共通':spec.group_map[id]?.name;
export function buildRecipeCatalog(spec, materialSpec) {
  const effects=new Map(spec.effects.map(x=>[x.id,x]));
  const rankMap=new Map(spec.ranks.map((x,i)=>[x.id,{...x,index:i}]));
  const rankRecipes=new Map(materialSpec.effect_rank_recipes.map(r=>[r.effect_id+'|'+r.rank,r]));
  const unique=new Map(materialSpec.material_catalog.map(x=>[x.id,x]));
  const source=new Map();
  for(const row of materialSpec.source_rows) {
    if(!source.has(row.material_id))source.set(row.material_id,[]);
    source.get(row.material_id).push(row);
  }
  const seen=new Set();
  const result=materialSpec.item_recipes.map(row=>{
    const rank=rankMap.get(row.rank), effect=effects.get(row.effect_id), group=groupLabel(spec,row.group);
    const recipe=rankRecipes.get(row.effect_id+'|'+row.rank);
    if(!rank||!effect||!group||!recipe||seen.has(row.item_id)||row.item_id!=='gem_'+row.group+'_'+row.effect_id+'_'+row.rank||
       effect.group_specific!==(row.group!=='all')||!positive(row.unlock_star)||row.unlock_star>12||!Number.isSafeInteger(row.gold)||row.gold<0)throw Error('レシピのID・効果・等級・費用が不正です。');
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
    return {id:row.item_id,name:row.item_name,rank:row.rank,rankLabel:rank.name,group:row.group,groupLabel:group,category:effect.category,effectId:effect.id,
      description:effect.effect+' '+effect.values[rank.index]+effect.unit,cost:row.capacity_cost,unlock:row.unlock_star,
      special:recipe.special_unlock??'',gold:row.gold,routes:mapped};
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
    return {...m,required,owned,missing:Math.max(0,required-owned)};
  });
  const reasons=[];
  if(state.progress<item.unlock)reasons.push('攻略到達★'+item.unlock+'で解禁');
  if(item.special&&!state.specialUnlocked?.(item))reasons.push('追加解禁条件を満たしていません');
  if(materials.some(m=>m.missing>0))reasons.push('素材不足');
  if(state.gold<cost)reasons.push('所持金不足');
  if(state.readOnly)reasons.push('操作できない状態です');
  return {item,routeIndex,amount,cost,materials,reasons,available:reasons.length===0};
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
  const known=row.type!=='unique'||row.owned>0||disclosure.materialKnown(row.id);
  return {name:known?row.name:'未確認の固有素材',locations:row.type==='unique'?row.locations.flatMap(loc=>{
    const site=disclosure.siteKnown(loc.dungeon_id)?loc.dungeon_name:null;
    const enemy=disclosure.enemyKnown(loc.enemy_id)?loc.enemy_name:null;
    return site||enemy?[{site:site||'未確認の地点',enemy:enemy||'未確認の敵'}]:[];
  }):[]};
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

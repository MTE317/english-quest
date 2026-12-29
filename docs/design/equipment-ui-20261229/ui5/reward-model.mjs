// A4 design-only quote, not the current game's payment engine.
export const gradeForStar=star=>star>=9?2:star>=5?1:0;
export const gradeNames=['下級','中級','上級'];
export const categories={weapon:'武器',armor:'防具',shield:'盾',cloak:'マント',accessory:'アクセサリー'};
export const effectNames={search:'装備探索',precise:'詳細探索',quantity:'数量上昇',quality:'品質上昇'};
export function quoteA4(spec,ui,site,selection,{cleared=false,stock={},gold=0,reservedSlots=0}={}){
  const reasons=[],costs=[],materials=new Map(),seen=new Set();
  if(!site||!Number.isInteger(site.star)||site.star<1||site.star>12||!Number.isInteger(site.battles)||site.battles<1)throw Error('地点が不正です');
  const grade=gradeForStar(site.star);
  if(!Number.isInteger(reservedSlots)||reservedSlots<0||reservedSlots>3||selection.length+reservedSlots>spec.slots)reasons.push('共通3枠を超えています');
  const rateKey={search:'category',precise:'precise',quantity:'quantity',quality:'quality'};
  for(const entry of selection){
    const key=entry.key,rate=spec.cost_rate[rateKey[key]];
    if(!Object.hasOwn(effectNames,key)||!Number.isFinite(rate)){reasons.push('未定義の効果');continue;}
    if(seen.has(key)){reasons.push('同じ効果は1枠まで');continue;}
    seen.add(key);
    if(key==='search'&&!Object.hasOwn(categories,entry.target))reasons.push('装備分類を選択してください');
    if(key==='precise'&&!ui.targets.some(t=>t.star===site.star&&t.id===entry.target))reasons.push('この★に対象装備がありません');
    if(key==='quality'&&!cleared)reasons.push('品質上昇はこの地点の踏破後に解禁');
    const amount=Math.max(10,Math.round(spec.reference_gold[site.star-1]*rate*site.battles/5/10)*10);
    costs.push({key,gold:amount});
    const material=key==='quality'?spec.material_ids.quality[grade]:key==='precise'||key==='quantity'?spec.material_ids.search[grade]:null;
    const count=key==='quantity'?spec.quantity_stone_cost:key==='precise'?spec.precise_stone_cost:key==='quality'?spec.quality_stone_cost:0;
    if(material)materials.set(material,(materials.get(material)??0)+count);
  }
  if(seen.has('search')&&seen.has('precise'))reasons.push('装備探索と詳細探索は併用できません');
  const total=costs.reduce((n,row)=>n+row.gold,0);
  const requirements=[...materials].map(([id,count])=>({id,count,owned:stock[id]??0}));
  for(const row of requirements)if(row.owned<row.count)reasons.push('素材不足：'+row.id);
  if(gold<total)reasons.push('ゴールド不足');
  return {grade,costs,gold:total,materials:requirements,reasons,available:reasons.length===0};
}
export function candidateGearGroups(items,models){
  const byId=new Map(models.map(m=>[m.id,m])),groups=new Map();
  for(const item of items){
    const model=byId.get(item.modelId);
    if(!model||!Number.isInteger(item.quality)||item.quality<0||item.quality>3)throw Error('装備候補が不正です');
    const key=JSON.stringify([model.id,item.quality]),previous=groups.get(key);
    if(previous)previous.count++;
    else groups.set(key,{model,quality:item.quality,count:1});
  }
  return [...groups.values()].sort((a,b)=>b.model.star-a.model.star||b.quality-a.quality||a.model.name.localeCompare(b.model.name,'ja'));
}

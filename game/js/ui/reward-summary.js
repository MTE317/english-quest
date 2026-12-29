// Display-only projections of settled rewards. Never mutate, reroll or merge saved items.
const ordered = value => Array.isArray(value) ? value.map(ordered)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,ordered(value[k])])) : value;

// An individual equipment payload may contain affixes, fixed effects, quality,
// generated properties, or other metadata. Only the storage UID is irrelevant
// for display; any other difference must remain visible as a separate entry.
export function groupIdenticalGear(items=[]) {
  const groups=new Map();
  for(const item of items) {
    const {uid,...properties}=item;
    const key=JSON.stringify(ordered(properties));
    const group=groups.get(key);
    if(group)group.count++;
    else groups.set(key,{item,count:1});
  }
  return [...groups.values()];
}
export function aggregateRewardMaterials(rows=[]) {
  const counts=new Map();
  for(const {id,count} of rows) {
    if(typeof id!=='string'||!Number.isSafeInteger(count)||count<=0)continue;
    counts.set(id,(counts.get(id)??0)+count);
  }
  return [...counts].map(([id,count])=>({id,count}));
}
// clearMaterials is a subset of materials (already included in settlement).
// Separate it once, even if the same ID appears multiple times in either list.
export function rewardBreakdown(loot={}) {
  const total=aggregateRewardMaterials(loot.materials), clear=new Map(aggregateRewardMaterials(loot.clearMaterials).map(row=>[row.id,row.count]));
  const materials=[],clearMaterials=[];
  for(const row of total){
    const count=Math.min(row.count,clear.get(row.id)??0);
    if(count)clearMaterials.push({id:row.id,count});
    if(row.count>count)materials.push({id:row.id,count:row.count-count});
  }
  const gathered=aggregateRewardMaterials(loot.gathered);
  const gear=loot.gear??[];
  return {gear,materials,clearMaterials,gathered,
    gold:loot.gold??0,gearCount:gear.length,
    materialCount:total.reduce((n,row)=>n+row.count,0)+gathered.reduce((n,row)=>n+row.count,0)};
}

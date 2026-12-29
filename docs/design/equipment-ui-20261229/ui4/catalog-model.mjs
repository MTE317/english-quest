import { catalogNameMatches } from '../../../../game/js/ui/catalog-search.js';

const array=(v,label)=>{if(!Array.isArray(v))throw new Error(label+'が不正です');return v;};
function unique(rows,key,label){const ids=new Set();for(const row of rows){if(typeof row[key]!=='string'||!row[key]||ids.has(row[key]))throw new Error(label+'のIDが不正です');ids.add(row[key]);}return ids;}
function stats(v){return v&&typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(Number.isFinite);}
export function equipmentModels(doc){
  const rows=array(doc.models,'装備');unique(rows,'id','装備');
  for(const row of rows){if(typeof row.name!=='string'||typeof row.category!=='string'||!Number.isInteger(row.star)||row.star<1||row.star>12||
    !stats(row.base)||!Array.isArray(row.quality_base)||row.quality_base.length!==4||row.quality_base.some(v=>!stats(v)||Object.keys(v).sort().join()!==Object.keys(row.base).sort().join()))
    throw new Error('装備品質が不正です: '+row.id);}
  return rows;
}
export function magicEffects(spec){
  const rows=array(spec.effects,'魔石');unique(rows,'id','魔石');const groups=Object.entries(spec.group_map),ranks=array(spec.ranks,'等級');
  return rows.map(row=>({...row,variants:(row.group_specific?groups:[['all',{name:'共通'}]]).flatMap(([group,entry])=>ranks.map((rank,i)=>(
    {id:'gem_'+group+'_'+row.id+'_'+rank.id,group,groupName:entry.name,rank:rank.id,rankName:rank.name,
      value:row.values[i],cost:rank.cost,minStar:Math.max(rank.min_star,row.unlock_star)})))}));
}
export function materialSources(doc){
  const rows=array(doc.material_catalog,'素材'),ids=unique(rows,'id','素材'),sources=array(doc.source_rows,'入手先');
  for(const row of sources){if(!ids.has(row.material_id)||typeof row.enemy_id!=='string'||typeof row.dungeon_id!=='string'||!Number.isInteger(row.star))throw new Error('素材の入手先が不正です');}
  for(const row of rows)if(typeof row.name!=='string'||typeof row.tier!=='string')throw new Error('素材名が不正です');
  return {rows,sources};
}
// Project first, filter second. Unknown master names and source identities never
// participate in adventure-mode search, select options or rendered details.
export function projectEquipment(rows,record,full=false){
  return rows.filter(r=>full||Object.hasOwn(record,r.id)).map(r=>{
    const highest=full?3:record[r.id];
    return {id:r.id,name:r.name,category:r.category,star:r.star,fixed:r.fixed,quality_base:r.quality_base.slice(0,highest+1),highest};
  });
}
export function projectMagic(rows,seen,full=false){
  return rows.filter(r=>full||seen.has(r.id));
}
export function projectMaterials(data,history,full=false){
  const sources=data.sources.filter(s=>full||(history.enemies.has(s.enemy_id)&&history.sites.has(s.dungeon_id)));
  const rows=data.rows.filter(r=>full||history.materials.has(r.id)||sources.some(s=>s.material_id===r.id)).map(r=>({
    id:r.id,name:r.name,tier:r.tier,collected:history.materials.has(r.id),
    sources:sources.filter(s=>s.material_id===r.id).map(s=>({enemyId:s.enemy_id,enemyName:s.enemy_name,siteId:s.dungeon_id,siteName:s.dungeon_name,star:s.star,dropPct:s.drop_pct}))
  }));
  return rows;
}
export function sourceGroups(rows,key){
  const groups=new Map();
  for(const r of rows)for(const s of r.sources){
    const id=key==='enemy'?s.enemyId:s.siteId,name=key==='enemy'?s.enemyName:s.siteName;
    if(!groups.has(id))groups.set(id,{id,name,sources:[]});
    groups.get(id).sources.push({materialName:r.name,...s});
  }
  return [...groups.values()];
}
export function searchRows(rows,query){return rows.filter(r=>catalogNameMatches(r.name,query));}

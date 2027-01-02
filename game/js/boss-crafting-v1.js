import {BOSS_GEAR,LEGEND_DROPS} from './boss-crafting-v1-data.js';
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const freeze=v=>{if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const legends=new Map(LEGEND_DROPS.map(r=>[r.id,freeze(r)]));
export const legendSource=(data,id)=>data.bossCraftingV1===true?legends.get(id):undefined;
export function installBossCraftingV1(data){
  need(data.craftingLootV1===true&&!data.bossCraftingV1&&data.fixedEquipmentCatalog.size===1457,'固有装備検証の前提が不正');
  const ordinary=data.fixedEquipmentCatalog, materials=new Map(data.materials), models=new Map();
  need(legends.size===27&&BOSS_GEAR.length===42,'固有装備マスター件数が不正');
  for(const row of legends.values()){
    need(!materials.has(row.id)&&row.drop_rate>0&&row.drop_rate<1&&row.sites.every(site=>data.dungeonFloors.some(f=>f.dungeonId===site&&f.floor===row.fixed_floor&&f.worldFixedEncounter?.enemies?.includes(row.source_enemy_id)))&&data.monsters.has(row.source_enemy_id),'レジェンド素材の入手先が不正');
    materials.set(row.id,freeze({id:row.id,name:row.name,rank:row.source_stars[0],kind:'legend',sellable:false,description:'固有装備の制作に使用'}));
  }
  for(const row of BOSS_GEAR){
    const ref=ordinary.get(row.referenceId),e=row.specialEffect;
    need(ref&&ref.category===row.category&&ref.slot===row.slot&&!ordinary.get(row.id)&&!models.has(row.id)&&Object.keys(row.base).every(k=>Number.isFinite(row.base[k])),'固有装備参照が不正');
    const fixed={...row.fixedReference,element_resist_pp:{},status_resist_pp:{},stat_penalty_pct:{},special:{},bossEffect:e};
    if(e.kind==='element_resistance_pp')fixed.element_resist_pp[e.element]=e.value;
    if(e.kind==='element_resistance_pp_multi')for(const el of e.elements)fixed.element_resist_pp[el]=e.value_each;
    if(e.kind==='status_resistance_pp')for(const status of e.statuses)fixed.status_resist_pp[status]=e.value;
    if(e.kind==='mobility'){fixed.spd_pct=e.spd_pct;fixed.eva_pp=e.eva_pp;}
    models.set(row.id,freeze({...ref,id:row.id,name:row.name,star:row.star,requiredLevel:row.requiredLevel,series:row.id,legacySourceId:ref.legacySourceId,qualityBase:[row.base],fixed,bossUnique:true,sellPrice:row.sellPrice,referenceId:row.referenceId}));
    need(row.routes.length===1&&row.routes[0].options.length===1&&row.routes[0].options[0].ingredients.every(i=>materials.has(i.id)), '固有装備素材が不正');
  }
  const all=freeze([...ordinary.models,...models.values()]);
  // Existing atStar/series callers use the ordinary pool for legacy expedition
  // rewards and starters. The catalog UI uses the explicitly unlocked recipes.
  data.fixedEquipmentCatalog=Object.freeze({...ordinary,size:all.length,models:all,get:id=>models.get(id)??ordinary.get(id),series:id=>models.has(id)?freeze([models.get(id)]):ordinary.series(id)});
  data.bossRecipeRows=freeze(BOSS_GEAR.map(({id,star,routes})=>({id,star,routes})));data.materials=materials;data.bossCraftingV1=true;data.rollBossLegendDrops=(...args)=>rollBossLegendDrops(data,...args);data.legendSource=id=>legendSource(data,id);
  return data;
}
export function rollBossLegendDrops(data,site,star,floor,enemies,rng){
  need(data.bossCraftingV1===true,'固有素材の検証モードが不正');
  const result={};
  for(const row of legends.values()){
    if(!row.sites.includes(site)||!row.source_stars.includes(star)||row.fixed_floor!==floor)continue;
    for(const enemy of enemies){
      if(enemy.monsterId!==row.source_enemy_id||enemy.fled||enemy.rare||(enemy.hp>0&&!enemy.statuses?.petrify))continue;
      const n=rng();need(Number.isFinite(n)&&n>=0&&n<1,'レジェンド抽選乱数が不正');
      if(n<row.drop_rate)result[row.id]=(result[row.id]??0)+1;
    }
  }
  return result;
}

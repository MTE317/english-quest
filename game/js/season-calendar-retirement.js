// Public world v4. Archive v3 unchanged so already-started expeditions can end
// under their original rules. Real-world learning dates are not game-calendar dates.
import { installWorldData } from './world-journey.js?v=enemy-redesign-runtime-1';

// Archived v3 expeditions and existing seeded comparison scripts need stable labels/order,
// not a live calendar master. Match the original CSV exactly.
export const ARCHIVED_SEASON_ROWS = Object.freeze([
  ['spring','春'], ['summer','夏'], ['autumn','秋'], ['winter','冬'],
].map(([id,name],index)=>Object.freeze({id,name,month_in_year:String(index+1)})));

export const SEASON_CALENDAR_REVISION = 'world-enemy-v4';
export const FORMER_SEASONAL_NORMALS = Object.freeze([
  'pollen_bug','snow_hare','glowmoss_sprite','mushroom_soldier',
  'fire_lizard','dark_crow','ice_ghost','kamaitachi',
]);
const BOUNTIES = {
  wandering_armor: {
    site:'map2_old_catacombs', star:2, floors:[4,5], escortCounts:{1:100},
    stats:{level:19,hp:2100,str:145,mag:110,def:55,res:42,spd:33,mp:22},
    referenceId:'skeleton', rewardGold:3000,
    skills:[
      {id:'basic',name:'剣の一閃',kind:'attack',type:'physical',element:'slash',targets:1,power:.85,weight:55,mp:0,cooldown:0},
      {id:'signature',name:'空鎧の盾',kind:'cover',type:'physical',targets:'otherEnemy',weight:30,mp:2,cooldown:2,when:{minOtherEnemies:1}},
      {id:'heavy',name:'重刃の一撃',kind:'charge',type:'physical',element:'slash',targets:1,power:1.45,weight:15,mp:4,cooldown:2,when:{fromRound:2}},
    ],
  },
  thunderbird: {
    site:'map2_forest_king_gate', star:3, floors:[4,5], escortCounts:{0:100},
    stats:{level:29,hp:2050,str:150,mag:190,def:40,res:49,spd:72,mp:26},
    referenceId:'owl_sage', rewardGold:8000,
    skills:[
      {id:'basic',name:'雷弾',kind:'attack',type:'magic',element:'thunder',targets:1,power:.85,weight:55,mp:0,cooldown:0},
      {id:'signature',name:'雷羽',kind:'attack',type:'magic',element:'thunder',targets:2,power:.56,weight:30,mp:2,cooldown:1,when:{minPlayerTargets:2}},
      {id:'storm',name:'轟雷の翼',kind:'charge',type:'magic',element:'thunder',targets:'all',power:.63,weight:15,mp:5,cooldown:2,when:{fromRound:2},maxUses:2},
    ],
  },
};
const bountyIds = new Set(Object.keys(BOUNTIES));
const normalIds = new Set(FORMER_SEASONAL_NORMALS);
const seasons = ['spring','summer','autumn','winter'];

// Fold each old seasonal branch into an ordinary weighted formation, conserving
// the expected annual frequency and the original enemy-count distribution.
// A promoted bounty's old branch becomes the original ordinary composition.
function ordinarySection(section) {
  const patterns = section.formation.patterns.flatMap(pattern => {
    const variants = Object.entries(pattern.seasonal_variants ?? {});
    let weight = pattern.weight;
    const result = [];
    for (const [index,[,variant]] of variants.entries()) {
      if (!normalIds.has(variant.to)) continue;
      const share = pattern.weight * variant.chance / seasons.length;
      if (!(share > 0)) continue;
      weight -= share;
      const enemies = [...pattern.enemies]; enemies[variant.slot] = variant.to;
      result.push({...pattern,id:pattern.id+'-ordinary-'+index,weight:share,enemies,seasonal_variants:{}});
    }
    if (weight > 0) result.unshift({...pattern,weight,seasonal_variants:{}});
    return result;
  });
  const pool = section.pool.filter(id => !bountyIds.has(id));
  if (patterns.some(p => p.enemies.some(id => !pool.includes(id)))) throw Error('通年編成の敵候補が不正です');
  return {...section,pool,formation:{...section.formation,patterns,
    strong:section.formation.strong.filter(id=>!bountyIds.has(id)),
    lowSupport:section.formation.lowSupport.filter(id=>!bountyIds.has(id))}};
}

function yearRoundEscorts(previous, nodes) {
  const result = {};
  for (const node of nodes) for (const option of node.bounties) for (const floor of option.floors) {
    for (const sizeText of Object.keys(option.escortCounts)) {
      const size = Number(sizeText);
      const key = [node.key,option.id,floor,'all',size].join('|');
      if (bountyIds.has(option.id)) {
        // The armored guardian has one ordinary companion; the bird is solo.
        result[key] = size === 0 ? [[[],1]] : [[['skeleton'],1],[['dark_crow'],1]];
        continue;
      }
      const combined = new Map();
      for (const season of seasons) {
        const oldKey = [node.key,option.id,floor,season,size].join('|');
        const choices = (previous[oldKey] ?? []).filter(([ids]) => ids.every(id=>!bountyIds.has(id)));
        const total = choices.reduce((sum,[,w])=>sum+w,0);
        if (!(total>0)) throw Error('通年の賞金首御供候補が不足：'+oldKey);
        for (const [ids,w] of choices) {
          const id=JSON.stringify(ids);
          combined.set(id,(combined.get(id)??0)+w/total/seasons.length);
        }
      }
      result[key]=[...combined].map(([ids,w])=>[JSON.parse(ids),w]);
    }
  }
  return result;
}

export function retireSeasonCalendar(previous) {
  if (!previous.worldEnemyRedesign || previous.worldRoutes?.nodes.length!==45) return previous;
  const data={...previous,seasonCalendarRetired:true,...(!previous.currentBattleOnly ? {previousEnemyRedesignWorld:previous} : {}),
    monsters:new Map([...previous.monsters].map(([id,m])=>[id,{...m,dungeons:[...m.dungeons]}])),
    materials:new Map(previous.materials), rewardProfiles:{...previous.rewardProfiles},
    balance:{...previous.balance,enemy_action_counts:{...previous.balance.enemy_action_counts}},
    monsterMaterialDrops:{...previous.monsterMaterialDrops,drops:new Map(previous.monsterMaterialDrops.drops),materials:new Map(previous.monsterMaterialDrops.materials)},
    extraNamedDrops:new Map(previous.extraNamedDrops),
  };
  const enemies={...previous.worldEnemyRedesign.enemies};
  for (const id of [...normalIds,...bountyIds]) {
    const m=data.monsters.get(id), drop=data.monsterMaterialDrops.drops.get(id), cfg=BOUNTIES[id];
    if (!m||!drop||drop.role!=='seasonal') throw Error('季節敵の分類が不正：'+id);
    m.season='all';m.replaces=null;m.role=cfg?'bounty':'normal';
    const role=cfg?'bounty':'normal';
    data.monsterMaterialDrops.drops.set(id,{...drop,role});
    enemies[id]={...enemies[id],grade:role,season:'all'};
    // Existing named items and their IDs survive; now use ordinary rates.
    for (const [key,entry] of data.extraNamedDrops) if(key.startsWith(id+':')) data.extraNamedDrops.set(key,{...entry,role});
    if (!cfg) continue;
    m.fixedStats={...cfg.stats};
    m.skillProfile={...m.skillProfile,level:cfg.stats.level,skills:cfg.skills.map((a,i)=>({...a,id:id+'_'+a.id,basic:i===0,magic:a.type==='magic'}))};
    data.balance.enemy_action_counts[id]=2;
    enemies[id]={...enemies[id],level:cfg.stats.level,stats:Object.fromEntries(Object.entries(cfg.stats).filter(([k])=>k!=='level')),actions:cfg.skills};
    data.rewardProfiles[id]={role:'bounty',referenceId:cfg.referenceId,experienceMultiplier:3,apMultiplier:3,
      gold:cfg.rewardGold,fame:0,common:{id:drop.common,min:5,max:10},extras:[]};
  }
  // Preserve archived materials and their IDs; no inventory conversion or loss.
  // Legacy season_rare still uses its existing enchantment semantics.
  const nodes=previous.worldRoutes.nodes.map(node=>{
    const {seasons:unused,warpShardSeasons:unusedWarp,...rest}=node;
    const bounties=[...node.bounties];
    for (const [id,cfg] of Object.entries(BOUNTIES)) if(cfg.site===node.id) {
      bounties.push({id,floors:cfg.floors,escortCounts:cfg.escortCounts,rewardStar:cfg.star,rewardGold:cfg.rewardGold,material:data.monsterMaterialDrops.drops.get(id).common});
    }
    return {...rest,sections:node.sections.map(ordinarySection),bounties,
      exits:node.exits.map(({seasons:unused,...exit})=>exit)};
  });
  for (const [id,cfg] of Object.entries(BOUNTIES)) {
    if(!nodes.some(n=>n.id===cfg.site && n.rank===cfg.star && n.bounties.some(b=>b.id===id))) throw Error('新賞金首の配置が不正：'+id);
  }
  const bountyEscorts=yearRoundEscorts(previous.worldEnemyRedesign.bountyEscorts,nodes);
  data.worldEnemyRedesign={...previous.worldEnemyRedesign,enemies,nodes:Object.fromEntries(nodes.map(n=>[n.id,n])),bountyEscorts};
  // Pin a new stat revision for the two promoted enemies; previous revisions
  // keep their old role/level and are available to interrupted expeditions.
  if(previous.encounterStatPreview) {
    const revisions=new Map(previous.encounterStatPreview.revisions),active={...previous.encounterStatPreview.active};
    for(const [id,cfg] of Object.entries(BOUNTIES)) {
      const star=cfg.star,old=revisions.get(star+':'+active[star]);
      if(!old?.has(id)) throw Error('新賞金首の能力版が不正：'+id);
      const revision=Math.max(...[...revisions.keys()].filter(k=>k.startsWith(star+':')).map(k=>Number(k.split(':')[1])))+1;
      const rows=new Map(old);rows.set(id,Object.freeze({...cfg.stats}));revisions.set(star+':'+revision,rows);active[star]=revision;
    }
    data.encounterStatPreview={revisions,active:Object.freeze(active)};
  }
  const sites=new Set(nodes.map(n=>n.id));
  data.dungeons=new Map([...previous.dungeons].filter(([id])=>!sites.has(id)));
  data.dropTables=new Map([...previous.dropTables].filter(([id])=>!sites.has(id)));
  data.dungeonFloors=previous.dungeonFloors.filter(row=>!sites.has(row.dungeonId));
  const {seasonalWeightMultiplier:unused,expeditionDays:unusedDays,...routes}=previous.worldRoutes;
  installWorldData(data,{...routes,encounterRevision:SEASON_CALENDAR_REVISION,nodes});
  for(const id of sites) delete data.dungeons.get(id).days;
  return data;
}

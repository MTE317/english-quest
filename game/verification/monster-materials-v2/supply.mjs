import { GAME_FILES,buildGameData } from '../../js/gamedata.js';
import { dropRefreshMaterialCandidates } from '../../js/drop-refresh-materials.js';
import { dropRefreshRole } from '../../js/drop-refresh.js';
import { materialCandidates } from '../../js/monster-material-drops.js';
import { bountyProbability } from '../../js/encounter.js?v=comprehensive-audit-1';
import { readCsv,readJson } from '../../tests/helpers.js';
import { writeFileSync } from 'node:fs';

export function loadRaw({currentMap1=false}={}) {
  const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key,path]) =>
    [key,path.endsWith('.json') ? readJson(path) : readCsv(path).rows]));
  for (const [key,file] of Object.entries({map1Crafting:'map1_crafting.json',worldEnemyRedesign:'world_enemy_redesign.json',monsterMaterialDrops:'monster_material_drops_v2.json'})) raw[key]=readJson(file);
  if (currentMap1) {
    raw.worldStar1Encounters=readJson('world_star1_encounters.json');
  } else if (raw.balance.encounter_stat_preview?.some(x=>x.star===1&&x.revision===1)) {
    // Most callers explicitly exercise the pre-v3 fixtures. Use their archived ★1
    // snapshot, rather than loading a current profile for a v3-only monster ID.
    raw.balance.encounter_stat_preview=raw.balance.encounter_stat_preview
      .filter(x=>x.star!==1||x.revision===1).map(x=>x.star===1?{...x,enabled:true}:x);
  }
  return raw;
}

const add = (map,id,amount) => map[id] = (map[id] ?? 0) + amount;
const total = rows => rows.reduce((a,b) => a+b,0);
const sum = map => total(Object.values(map));

/** Formation weights and seasonal replacement, exactly, including optional bounty/escorts. */
export function measureSupply(data) {
  const output=[];
  for (const node of data.worldRoutes.nodes) for (const {id:season} of data.seasons) {
    const foes={}, bountyFoes={};
    const floors=data.dungeonFloors.filter(row=>row.dungeonId===node.id);
    for (const row of floors) {
      const fixed=row.worldFixedEncounter;
      if (fixed) { for (const id of fixed.enemies) add(foes,id,1); continue; }
      const f=row.worldEncounter?.formation;
      if (!f) throw Error(node.id + ':' + row.floor + ' has no authored formation');
      for (const [n,nWeight] of Object.entries(f.counts)) {
        if (!nWeight) continue;
        const patterns=f.patterns.filter(row=>row.count===Number(n) && row.weight>0);
        for (const p of patterns) {
          const w = nWeight / sum(f.counts) * p.weight / total(patterns.map(p=>p.weight));
          const variant=p.seasonal_variants[season];
          for (const [slot,id] of p.enemies.entries()) {
            if (variant?.slot===slot && variant.chance>0) add(foes,variant.to,w*variant.chance);
            if (variant?.slot!==slot || variant.chance<1) add(foes,id,w*(variant?.slot===slot ? 1-variant.chance : 1));
          }
        }
      }
    }
    const bounties=node.bounties ?? [];
    const bountyChance=bounties.length ? bountyProbability(data,{party:[]},node.id,false,false,data.worldRoutes.bountyChance) : 0;
    for (const b of bounties) {
      const probability=bountyChance / bounties.length;
      add(bountyFoes,b.id,probability);
      for (const floor of b.floors) for (const [size,w] of Object.entries(b.escortCounts)) {
        if (!w) continue;
        const options=data.worldEnemyRedesign.bountyEscorts[[node.key,b.id,floor,data.seasonCalendarRetired?'all':season,size].join('|')];
        const denom=total(options.map(x=>x[1]));
        for (const [ids,weight] of options) if (weight>0) for (const id of ids) {
          add(bountyFoes,id,probability/b.floors.length*w/sum(b.escortCounts)*weight/denom);
        }
      }
    }
    const dropRows=dict=>Object.entries(dict).flatMap(([id,n])=>{
      // 旧素材を持たない拡張地点は公開中の魔素・エッセンスを集計。
      const mats=data.monsterMaterialDrops.sites.has(node.id) ? materialCandidates(data,id)
        : dropRefreshMaterialCandidates(data,id,node.rank,dropRefreshRole(data,{monsterId:id,
          boss:data.monsters.get(id).isBoss,bounty:data.monsters.get(id).role==='bounty'}));
      if (!mats.length) throw Error('No material table: ' + id);
      return mats.map(m=>[m.id,n*m.chance*(m.min+m.max)/2]);
    });
    const supply={}, bountySupply={};
    for (const [id,n] of dropRows(foes)) add(supply,id,n);
    for (const [id,n] of dropRows(bountyFoes)) add(bountySupply,id,n);
    output.push({id:node.id,region:node.region??1,star:node.rank,season,battles:floors.length,kills:sum(foes),bountyChance,foes,bountyFoes,supply,bountySupply});
  }
  return output;
}

if (process.argv.includes('--write')) {
  const data=buildGameData(loadRaw());
  const rows=measureSupply(data);
  const dir=new URL('./',import.meta.url);
  const label=x=>Number(x.toFixed(5));
  const header='site,region,star,season,battles,kills,bountyChance,material,kind,materialStar,base,bountyExtra\n';
  const body=rows.flatMap(row=>[...new Set([...Object.keys(row.supply),...Object.keys(row.bountySupply)])].sort().map(id=>{
    const mat=data.materials.get(id);
    return [row.id,row.region,row.star,row.season,row.battles,label(row.kills),row.bountyChance,id,mat.kind,mat.rank,label(row.supply[id]??0),label(row.bountySupply[id]??0)].join(',');
  })).join('\n');
  writeFileSync(new URL('site-supply.csv',dir),header+body+'\n');
  console.log(rows.length,'site-season cases');
}

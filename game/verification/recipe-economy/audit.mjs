import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadData } from '../../../sim/balance.mjs';
import { materialsForEnemy } from '../../js/loot.js';
import { matchesNeed, parseMaterialNeed } from '../legacy-town/material-needs.js';
import * as monsterRewards from '../../js/monster-rewards.js';

export function auditRecipes(data) {
  const cfg=data.worldRoutes;
  const nodes=new Map(cfg.nodes.map(n=>[n.key,n]));
  const stones=new Map(cfg.stones.map(s=>[s.id,s]));
  const optional=new Set(['15','18','27','36','45']);
  const visits=new Map();
  const queue=[{ key:cfg.startStone, battles:0, optional:false }];
  while(queue.length) {
    queue.sort((a,b)=>Number(a.optional)-Number(b.optional) || a.battles-b.battles);
    const visit=queue.shift(), key=visit.key;
    if(visits.has(key)) continue;
    visits.set(key,visit);
    const stone=stones.get(key), node=nodes.get(key);
    if(!stone && (!node || node.pending)) continue;
    const targets=stone?.entries ?? node.exits.map(exit=>exit.to).filter(Boolean);
    for(const to of targets) queue.push({
      key:to, battles:visit.battles+(node?.battles??0), optional:visit.optional||optional.has(to),
    });
  }
  const sources=new Map();
  function record(id,node,floor,monster,season,role,convertedFrom=null) {
    const rows=sources.get(id) ?? new Map();
    const candidate={id,node:node.key,floor,monster,season,role,
      optional:visits.get(node.key).optional||role==='bounty',convertedFrom};
    const key=JSON.stringify(candidate);
    rows.set(key,candidate);
    sources.set(id,rows);
  }
  function inspect(node,floor,id,role,forcedSeason=null) {
    const m=data.monsters.get(id);
    const season=forcedSeason??m.season??'all';
    // 乱数を0に固定し、現行の戦闘ドロップ処理で出得る候補を採取。確率・所要時間の試算ではない。
    const rewardProfile=monsterRewards.snapshotRewardProfile?.(data,id);
    for(const drop of materialsForEnemy(data,node.id,{monsterId:id,boss:role==='boss',bounty:role==='bounty',rewardProfile},()=>0)) {
      record(drop.id,node,floor,id,season,role);
      const converted=data.essences.conversions[drop.id];
      if(converted) record(converted,node,floor,id,season,role,drop.id);
    }
  }
  for(const n of cfg.nodes) {
    if(n.pending||!visits.has(n.key)) continue;
    for(const section of n.sections) {
      const floor=section.floorNumbers?.[0]??1;
      if(section.formation) {
        for(const p of section.formation.patterns) {
          if(!p.weight||!section.formation.counts[p.count]) continue;
          for(const id of p.enemies) inspect(n,floor,id,'normal');
          for(const [season,v] of Object.entries(p.seasonal_variants??{})) {
            if(v.chance>0) inspect(n,floor,v.to,'normal',season);
          }
        }
      } else {
        for(const id of section.pool) {
          const level=data.monsters.get(id)?.fixedStats?.level;
          if(section.counts[0]===section.counts[1]&&section.maxCountLevel!=null&&level>section.maxCountLevel) continue;
          inspect(n,floor,id,'normal');
        }
      }
    }
    for(const [floor,b] of Object.entries(n.fixedBattles??{})) {
      for(const id of b.enemies) inspect(n,Number(floor),id,id===b.boss?'boss':'normal');
    }
    if(!n.fixedBattles&&n.bossId) inspect(n,n.battles,n.bossId,'boss');
    for(const bounty of n.bounties??[]) {
      if(data.rewardProfiles?.[bounty.id]?.role==='bounty') {
        inspect(n,bounty.floors?.[0]??1,bounty.id,'bounty');
      } else if(bounty.material) {
        record(bounty.material,n,bounty.floors?.[0]??1,bounty.id,'all','bounty');
      }
    }
  }

  function matchSource(need) {
    const all=[...sources.entries()].flatMap(([id, rows])=>matchesNeed(data,id,need)?[...rows.values()]:[]);
    const compare=(a,b)=>Number(a.optional)-Number(b.optional) || Number(a.season!=='all')-Number(b.season!=='all') ||
      visits.get(a.node).battles-visits.get(b.node).battles || a.floor-b.floor || a.node.localeCompare(b.node);
    return all.sort(compare);
  }
  function unlock(level) {
    const rank=data.ranks.find(r=>r.facilityCap>=level);
    return { level, rank:rank?.id, fame:rank?.pointsRequired,
      investment:data.facilityRanks.filter(r=>Number(r.rank)<=level).reduce((n,r)=>n+Number(r.invest_cost),0) };
  }
  function purposeKey(def) {
    return JSON.stringify([def.slot,def.kind,def.armorWeight,def.addedElement,Object.keys(def.fixedEffects).sort()]);
  }
  const samePurpose=new Map();
  for(const r of data.recipes) {
    const def=data.equipment.get(r.id), key=purposeKey(def);
    samePurpose.set(key,[...samePurpose.get(key)??[],def]);
  }
  function classify(r,def,needs) {
    if(!def) return '';
    if(r.id.endsWith('_boss') || needs.some(n=>n.id&&data.materials.get(n.id)?.kind==='boss')) {
      return '維持：ボス由来の個別処方';
    }
    const interchangeable=samePurpose.get(purposeKey(def)).filter(other=>other.id!==def.id);
    if(def.star>=4 && interchangeable.length) {
      return '統合候補：装備種・属性・効果種別が同じ '+interchangeable.map(d=>d.id).join('／');
    }
    if(needs.some(n=>!n.sources.length)) return '不足見直し：公開MAPに供給なし';
    return '維持：特色・対策候補';
  }
  function recipeRow(r,kind) {
    const def=kind==='equipment'?data.equipment.get(r.id):null;
    const item=kind==='alchemy'?data.items.get(r.result):null;
    const needs=parseMaterialNeed(data,r.materials).map(need=>({
      id:need.id??null,name:need.text,count:need.count,sources:matchSource(need),
    }));
    const noSource=needs.filter(n=>!n.sources.length).map(n=>n.id??n.name);
    const seasonalOrOptional=needs.filter(n=>n.sources.length&&!n.sources.some(s=>s.season==='all'&&!s.optional))
      .map(n=>n.id??n.name);
    const lockedUntil=unlock(Number(r.workshop_rank));
    return {kind,id:r.id,name:def?.name??item?.name,star:def?.star??null,qty:kind==='alchemy'?Number(r.qty):1,
      gold:Number(r.gold),materials:r.materials,noSource,seasonalOrOptional,lockedUntil,
      notes:classify(r,def,needs),needs};
  }
  const rows=[...data.recipes.map(r=>recipeRow(r,'equipment')),...data.alchemyRecipes.map(r=>recipeRow(r,'alchemy'))];
  const tally={};
  for(const r of rows) {
    const group=r.kind==='equipment' ? `装備★${r.star}` : `調合所Lv${r.lockedUntil.level}`;
    const row=tally[group]??={total:0,withAllSources:0,seasonalOrOptional:0};
    row.total++;
    if(!r.noSource.length) row.withAllSources++;
    if(!r.noSource.length&&r.seasonalOrOptional.length) row.seasonalOrOptional++;
  }
  const summarize=n=>n.sources.length?n.sources.map(s=>`${s.node}:${s.monster}/${s.role}/${s.season}${s.optional?'(任意)':''}${s.convertedFrom?'〔'+s.convertedFrom+'×5→〕':''}`).filter((x,i,arr)=>arr.indexOf(x)===i).join('、'):'供給なし';
  const columns=['区分','ID','名称','装備★','完成個数','費用G','材料','解禁Lv','必要ランク','名声','累計投資G','判定','供給なし','季節・任意限定','素材別供給先'];
  const csvCell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  const csvRows=rows.map(r=>[r.kind,r.id,r.name,r.star,r.qty,r.gold,r.materials,r.lockedUntil.level,r.lockedUntil.rank,r.lockedUntil.fame,r.lockedUntil.investment,
    r.notes,r.noSource.join('、'),r.seasonalOrOptional.join('、'),r.needs.map(n=>`${n.name}×${n.count}＝${summarize(n)}`).join('；')]);
  const csv='\uFEFF'+[columns,...csvRows].map(row=>row.map(csvCell).join(',')).join('\n')+'\n';
  const found={dungeons:[...nodes.keys()].filter(key=>visits.has(key)),tally,
    totals:Object.fromEntries(['equipment','alchemy'].map(kind=>[kind,rows.filter(r=>r.kind===kind).length])),
    equipmentClassification:rows.filter(r=>r.kind==='equipment').reduce((m,r)=>(m[r.notes.split('：')[0]]=(m[r.notes.split('：')[0]]??0)+1,m),{}),
    baseAlchemyRareOrMissing:rows.filter(r=>r.kind==='alchemy'&&r.lockedUntil.level<=5&&(r.noSource.length||r.seasonalOrOptional.length))
      .map(({id,noSource,seasonalOrOptional})=>({id,noSource,seasonalOrOptional})),
    iiMissing:rows.filter(r=>r.kind==='alchemy'&&/^rc_(?:buff|resist|sres)_.+_2$/.test(r.id)&&r.noSource.length)
      .map(({id,noSource})=>({id,noSource})),
  };
  return {rows, summary:found, csv};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const worldLayout=process.env.EQ_WORLD_LAYOUT??'map2';
  if(!/^map[2-5]$/.test(worldLayout)) throw new Error(`未対応の地図：${worldLayout}`);
  const {summary,csv}=auditRecipes(loadData({worldLayout}));
  if(process.argv[2]) writeFileSync(process.argv[2],csv);
  console.log(JSON.stringify(summary,null,2));
}

import { writeFileSync } from 'node:fs';
import { loadData } from '../../../sim/balance.mjs';
import { materialsForEnemy } from '../../js/loot.js';
import { matchesNeed, parseMaterialNeed } from '../../js/town.js';
import { snapshotRewardProfile } from '../../js/monster-rewards.js';

const layout=process.env.EQ_WORLD_LAYOUT??'map4';
const data=loadData({worldLayout:layout});
const uses=new Map();
const essenceUses=data.essences.conversions;
for (const [kind,list] of [['制作',data.recipes],['調合',data.alchemyRecipes]]) {
  for (const recipe of list) for (const need of parseMaterialNeed(data,recipe.materials))
    for(const [id,material] of data.materials) if (matchesNeed(data,id,need)) {
      const key=kind==='制作'?recipe.id:recipe.id;
      const names=uses.get(id)??new Set();
      names.add(key);
      uses.set(id,names);
    }
}
const result=[];
const unique=values=>[...new Set(values.filter(Boolean))].sort();
function row(n,id,role,floors) {
  const m=data.monsters.get(id), profile=snapshotRewardProfile(data,id);
  const attacks=unique([m.attackElement??'blunt',...m.skillProfile?.skills.filter(s=>s.kind==='attack').map(s=>s.element??m.attackElement??'blunt')??[]]);
  const weakness=unique(m.weak??[]);
  const materialIds=materialsForEnemy(data,n.id,{monsterId:id,boss:role==='boss'||role==='midboss',bounty:role==='bounty',rewardProfile:profile},()=>0).map(x=>x.id);
  const conversions=unique(materialIds.map(id=>essenceUses[id]));
  const recipes=unique([...materialIds,...conversions].flatMap(id=>[...uses.get(id)??[]]));
  result.push({map:n.region,node:n.key,location:n.name,role,floors,id,name:m.name,level:m.fixedStats?.level??null,season:m.season||'all',types:m.types,
    attacks,weakness,materials:materialIds,conversions,recipes,
    genericCraft:unique(conversions.map(id=>data.materials.get(id)?.essenceStage)),
    gear:profile?.unique?.id??null,baseExp:profile?.exp??m.baseExp??null,baseAp:profile?.ap??m.baseAp??null});
}
for(const n of data.worldRoutes.nodes.filter(n=>!n.pending)){
  const floorSets=new Map();
  for(const section of n.sections)for(const id of section.pool) {
    const fs=floorSets.get(id)??new Set();
    for(const f of section.floorNumbers??[])fs.add(f);
    floorSets.set(id,fs);
  }
  for(const [id,fs] of floorSets)row(n,id,'normal',[...fs].sort((a,b)=>a-b));
  for(const [f,b] of Object.entries(n.fixedBattles??{})){
    for(const id of b.enemies)row(n,id,id!==b.boss?'normal':Number(f)===n.battles&&n.bossKind!=='中ボス'?'boss':'midboss',[Number(f)]);
  }
  if(!n.fixedBattles&&n.bossId)row(n,n.bossId,n.bossKind==='中ボス'?'midboss':'boss',[n.battles]);
  for(const b of n.bounties??[])row(n,b.id,'bounty',b.floors??[]);
}
const summarize=(rows)=>{
  const types=unique(rows.flatMap(r=>r.types)), attacks=unique(rows.flatMap(r=>r.attacks)), weakness=unique(rows.flatMap(r=>r.weakness));
  const conversions=unique(rows.flatMap(r=>r.conversions));
  return {
    nodes:unique(rows.map(r=>r.node)).length,placedEnemies:unique(rows.map(r=>r.id)).length,
    bounties:unique(rows.filter(r=>r.role==='bounty').map(r=>r.id)).length,
    types, attacks, weakness, conversions,
    missingTypes:[...data.monsterTypes.keys()].filter(id=>!types.includes(id)),
    missingAttackElements:[...data.elements.keys()].filter(id=>!attacks.includes(id)),
    missingWeaknesses:[...data.elements.keys()].filter(id=>!weakness.includes(id)),
  };
};
const byMap=Object.fromEntries(unique(result.map(r=>r.map)).map(map=>[map,summarize(result.filter(r=>r.map===map))]));
if(process.argv[2]) {
  const keys=Object.keys(result[0]);
  const csv=s=>'"'+String(s??'').replaceAll('"','""')+'"';
  writeFileSync(process.argv[2],'\uFEFF'+[keys.join(','),...result.map(r=>keys.map(k=>csv(Array.isArray(r[k])?r[k].join('|'):r[k])).join(','))].join('\n')+'\n');
}
console.log(JSON.stringify({layout,all:summarize(result),byMap},null,2));

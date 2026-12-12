import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {measureSupply} from '../monster-materials-v2/supply.mjs';
import {readEnemyStatPreview} from './pilot.mjs';
const star=Number(process.argv[2]);
assert(Number.isInteger(star)&&star>=3&&star<=7);
const data=await loadLiveData();
const {profiles}=readEnemyStatPreview(star);
const matrix=new Map();
const columns=['level','hp','str','mag','def','res','spd','mp'];
for(const row of measureSupply(data).filter(row=>row.star===star)){
  for(const [source,found] of [['通常・固定',row.foes],['賞金首戦',row.bountyFoes]]) {
    for(const [id,weight] of Object.entries(found)){
      if(weight<=0)continue;
      const key=row.id+'|'+id;
      if(!matrix.has(key)) matrix.set(key,{site:row.id,id,sources:new Set(),seasons:new Set()});
      const record=matrix.get(key);
      record.seasons.add(row.season);record.sources.add(source);
    }
  }
}
console.log(['site','dungeon','enemy','name','role','appearances','seasons',...columns.flatMap(k=>[`before_${k}`,`after_${k}`])].join('\t'));
for(const {site,id,sources,seasons} of matrix.values()){
  const m=data.monsters.get(id), candidate=profiles[id];
  assert(candidate,id);
  console.log([site,data.dungeons.get(site).name,id,m.name,data.monsterMaterialDrops.drops.get(id).role,
    [...sources].join('/'),[...seasons].join('/'),...columns.flatMap(k=>[m.fixedStats[k],candidate[k]])].join('\t'));
}

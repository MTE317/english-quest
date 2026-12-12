// Draft baseline from current authored stats. Draft revisions are never published by this tool.
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {measureSupply} from '../monster-materials-v2/supply.mjs';
import {levelBand} from '../../js/encounter-stat-preview.js';
const star=Number(process.argv[2]);
assert(Number.isInteger(star)&&star>=3&&star<=7,'star 3–7');
const d=await loadLiveData();
const sites=measureSupply(d).filter(r=>r.star===star);
const ids=[...new Set(sites.flatMap(r=>[...Object.keys(r.foes),...Object.keys(r.bountyFoes)]))].sort();
const profiles={};
// Normalize LEVEL by the old position across equivalent roles, not by copying
// the XP multiplier into HP/attack. Keep pre-existing hard gates as controls.
const groups=new Map();
function group(id) {
  const role=d.monsterMaterialDrops.drops.get(id).role;
  return ['normal','seasonal'].includes(role)?'normal':role;
}
for(const id of ids) {
  const key=group(id), old=d.monsters.get(id).fixedStats.level;
  const entry=groups.get(key)??[old,old];
  groups.set(key,[Math.min(old,entry[0]),Math.max(old,entry[1])]);
}
for(const id of ids) {
  const m=d.monsters.get(id),role=group(id), base=m.fixedStats;
  const [min,max]=levelBand(star,role), [bottom,top]=groups.get(role);
  const ratio=top===bottom?.5:(base.level-bottom)/(top-bottom);
  const level=Math.round(min+(max-min)*ratio);
  const valleyOnly=id.startsWith('map1_valley_');
  const hp=valleyOnly?1.05:role==='normal'?1.03:role==='strong'||role==='bounty'?1.02:1;
  const power=valleyOnly?1.02:role==='normal'&&ratio<.5?1.01:1;
  const offense=base.str>=base.mag?'str':'mag';
  profiles[id]={...base,level,hp:Math.round(base.hp*hp),[offense]:Math.round(base[offense]*power)};
}
const config={star,revision:1,enabled:true,profiles};
const path=new URL(`./star${star}.json`,import.meta.url);
writeFileSync(path,`{\n  "star": ${star}, "revision": 1, "enabled": true,\n  "profiles": {\n${Object.entries(profiles).map(([id,stats])=>`    "${id}": ${JSON.stringify(stats)}`).join(',\n')}\n  }\n}\n`,{flag:'wx'});
console.log(star,ids.length,new Set(sites.map(r=>r.id)).size);

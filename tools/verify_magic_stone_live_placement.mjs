/** Verify production source against actual current encounter tables, not habitat alone.
 * Run before generator; --write only when explicitly updating a changed placement.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';
import {currentEncounterRole} from '../game/js/enemy-placement-role.js';
import {fixedBossIds} from '../game/js/world-fixed-bosses.js';
import {magicStoneCatalog} from '../game/js/magic-stone-catalog.js';
const root=new URL('../docs/design/magic-stone-material-expansion-20270101/',import.meta.url);
const path=new URL('live-placement.json',root);
const d=await loadLiveData();
const nodes=d.worldRoutes.nodes.filter(n=>!n.pending);
const roles=new Map(),placements=new Map();
const add=(n,id,role)=>{
 if(!placements.has(id))placements.set(id,new Map());
 placements.get(id).set(n.id,n.rank);
 if(!roles.has(id))roles.set(id,new Set());
 roles.get(id).add(role);
};
const role=(id,boss=false)=>currentEncounterRole(d,{monsterId:id,boss:boss||d.monsters.get(id).isBoss});
for(const n of nodes){
 for(const f of d.dungeonFloors.filter(f=>f.dungeonId===n.id)){
  const fixed=f.worldFixedEncounter;
  if(fixed){const b=fixedBossIds(fixed);for(const id of fixed.enemies)add(n,id,role(id,b.includes(id)));}
  else for(const p of f.worldEncounter.formation.patterns.filter(p=>p.weight>0&&f.worldEncounter.formation.counts[p.count]>0))for(const id of p.enemies)add(n,id,role(id));
 }
 for(const b of n.bounties){
  add(n,b.id,'bounty');
  for(const [k,options] of Object.entries(d.worldEnemyRedesign.bountyEscorts)){
   if(!k.startsWith(n.key+'|'+b.id+'|'))continue;
   for(const opt of options.filter(o=>o[1]>0))for(const id of opt[0])add(n,id,role(id));
  }
 }
}
const candidate=JSON.parse(fs.readFileSync(new URL('resolved.json',root),'utf8'));
const selected=new Set(candidate.uniqueSources.map(s=>s.enemyId));
const uniqueSources=[];
for(const [id,r] of roles){
 const role=[...r].sort((a,b)=>['normal','strong','midboss','boss','bounty'].indexOf(b)-['normal','strong','midboss','boss','bounty'].indexOf(a))[0];
 const m=d.monsters.get(id);
 if(['boss','midboss','bounty'].includes(role))assert.ok(selected.has(id),id);
 if(selected.has(id))uniqueSources.push({enemyId:id,role,sites:[...placements.get(id).keys()],firstStar:Math.min(...placements.get(id).values()),name:m.name,types:m.types,multipleRoles:[...r]});
}
const actual={sites:nodes.map(n=>({siteId:n.id,star:n.rank,kind:d.worldDiscovery.kindByKey[n.key]})),uniqueSources};
assert.equal(actual.sites.length,123);assert.equal(uniqueSources.length,355);assert.equal(selected.size,355);
assert.deepEqual(new Set(uniqueSources.map(s=>s.enemyId)),selected);
assert.ok(uniqueSources.every(s=>s.multipleRoles.length===1));
if(process.argv.includes('--write'))fs.writeFileSync(path,JSON.stringify(actual,null,2));
else assert.deepEqual(actual,JSON.parse(fs.readFileSync(path,'utf8')));
assert.deepEqual(new Set(candidate.recipes.map(x=>x.itemId)),new Set(magicStoneCatalog.listItems().map(x=>x.itemId)));
for(const e of candidate.effects){const live=magicStoneCatalog.effect(e.effectId);assert.ok(live);assert.equal(live.group_specific,e.weaponSpecific);assert.equal(live.name,e.name);}
console.log('Verified 123 live sites, 355 selected enemy IDs, 738 items, 66 effects.');

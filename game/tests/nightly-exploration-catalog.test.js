import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {rareHabitatId} from '../js/rare-species.js';
import {currentMonsterRole} from '../js/enemy-placement-role.js';
import {catalogMonsters} from '../js/monster-catalog.js';
import {CHAMPION_TIERS} from '../js/arena-champions.js';
import {JOB_ARENA_TIERS} from '../js/arena-jobs.js';

const data=await loadLiveData();
test('公開図鑑の全敵に実際の出現経路があり、各地点の生息枠と正の重みを持つ編成が一致する',()=>{
 const ids=new Set();
 for(const node of data.worldRoutes.nodes.filter(n=>!n.pending)){
  const reachable=new Set();let ordinaryRareChance=false;
  for(const row of data.dungeonFloors.filter(r=>r.dungeonId===node.id)){
   if(row.worldFixedEncounter){for(const id of row.worldFixedEncounter.enemies)reachable.add(id);continue;}
   const f=row.worldEncounter?.formation;assert(f,node.id);
   for(const p of f.patterns.filter(p=>p.weight>0&&f.counts[p.count]>0)){
    for(const id of p.enemies)reachable.add(id);
    if(p.enemies.every(id=>currentMonsterRole(data,id)==='normal'))ordinaryRareChance=true;
   }
  }
  for(const bounty of node.bounties){
   reachable.add(bounty.id);
   for(const floor of bounty.floors)for(const [count,weight] of Object.entries(bounty.escortCounts)){
    if(weight<=0)continue;
    const choices=data.worldEnemyRedesign.bountyEscorts[[node.key,bounty.id,floor,'all',count].join('|')];
    assert(choices?.some(([,w])=>w>0),`${node.id}:${floor}:${count}`);
    for(const [escortIds,w] of choices)if(w>0)for(const id of escortIds)reachable.add(id);
   }
  }
  assert.deepEqual([...reachable].sort(),[...new Set(node.habitat.map(x=>x.id))].sort(),node.id);
  for(const id of reachable)ids.add(id);
  const rare=rareHabitatId(data,node.id);
  if(rare){assert(ordinaryRareChance,`${node.id} の希少種には通常個体のみの編成が必要`);ids.add(rare);}
 }
 for(const tier of [...JOB_ARENA_TIERS,...CHAMPION_TIERS])ids.add(tier.enemyId);
 assert.deepEqual([...new Set(catalogMonsters(data).map(m=>m.id))].sort(),[...ids].sort());
});

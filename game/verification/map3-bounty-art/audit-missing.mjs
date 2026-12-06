import { existsSync } from 'node:fs';
import { loadData } from '../../../sim/balance.mjs';
import { enemySpriteUrl } from '../../js/ui/enemy-sprite.js';
const data=loadData({worldLayout:'map5'});
const allMissing=new Set();
for(const map of [3,4,5]){
  const nodes=data.worldRoutes.nodes.filter(n=>n.region===map);
  const bosses=new Set(nodes.flatMap(n=>[n.bossId,...Object.values(n.fixedBattles??{}).map(e=>e.boss)]).filter(Boolean));
  const bounties=new Set(nodes.flatMap(n=>n.bounties.map(b=>b.id)));
  const byRole={normal:new Set(),bounty:new Set()};
  const missing={normal:new Set(),bounty:new Set()};
  for(const node of nodes)for(const {id} of node.habitat){
    if(bosses.has(id))continue;
    const role=bounties.has(id)?'bounty':'normal';
    byRole[role].add(id);
    const url=enemySpriteUrl(node.id,id);
    if(!url||!existsSync(new URL(url))){
      missing[role].add(id);
      allMissing.add(id);
    }
  }
  console.log(JSON.stringify({map,total:{normal:byRole.normal.size,bounty:byRole.bounty.size},
    missing:{normal:[...missing.normal].sort(),bounty:[...missing.bounty].sort()}}));
}
console.log(JSON.stringify({missingDistinctTotal:allMissing.size}));

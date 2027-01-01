import { makeEncounter } from '../../js/encounter.js';
import { rollBattleLoot } from '../../js/loot.js';

// 公開地点を使い、比較用の追加報酬の切り替えだけを検証データ内に閉じる。
export function rushFixture(live) {
  const node = {...live.worldRoutes.nodes.find(n=>n.key==='50')};
  const data = {...live,
    worldRoutes:{...live.worldRoutes,nodes:live.worldRoutes.nodes.map(n=>n.id===node.id?node:n)},
    balance:{...live.balance,loot_refresh:structuredClone(live.balance.loot_refresh)},
  };
  const route=data.dungeonFloors.filter(row=>row.dungeonId===node.id);
  const fixed=route.filter(row=>row.worldFixedEncounter);
  const enemies=fixed.map(row=>makeEncounter(data,node.id,row.floor,()=>0,{boss:true}));
  const fight=(game,rng,index)=>rollBattleLoot(data,game,node.id,fixed[index].floor,enemies[index],rng,{route});
  return {data,node,fight};
}

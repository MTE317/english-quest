import { readFileSync } from 'node:fs';
import { registerNamedDrops } from '../../js/drop-refresh-named.js';
import { rollBattleLoot } from '../../js/loot.js';

// 報酬だけの検証用。未公開の地形や敵を本番のルートへ追加しない。
const plan = JSON.parse(readFileSync(new URL('../../../docs/design/map6-encounter-rewards-draft-20261219.json',import.meta.url)));
const site = plan.sites.find(row=>row.key==='50');
export function rushFixture(live) {
  const node = {key:site.key, id:'fixture_rush', name:site.name, rank:site.star,region:6};
  const targets = plan.namedItems.filter(row=>row.star===node.rank);
  const data = {...live,
    equipment:new Map(live.equipment), monsters:new Map(live.monsters),
    dungeons:new Map(live.dungeons), dropTables:new Map(live.dropTables),
    worldRoutes:{...live.worldRoutes,nodes:[...live.worldRoutes.nodes,node]},
    balance:{...live.balance,loot_refresh:structuredClone(live.balance.loot_refresh)},
  };
  for(const key of ['individualEquipment','armorEquipment'])
    data[key]={...live[key],definitions:new Map(live[key].definitions)};
  const rows = new Map(live.introEquipmentTrial.rows);
  data.introEquipmentTrial={...live.introEquipmentTrial,rows};
  const enemies = Object.values(site.fixedBattles).flat().map(monsterId=>{
    const enemy=plan.enemies[monsterId];
    data.monsters.set(monsterId,{...enemy,id:monsterId});
    return {monsterId,boss:true,rewardProfile:{role:enemy.role}};
  });
  node.habitat=enemies.map(e=>({id:e.monsterId}));
  data.dungeons.set(node.id,{...node,incomeMul:site.gold.incomeMul});
  data.dropTables.set(node.id,site.gold);
  registerNamedDrops(data,targets.map(t=>{
    rows.set(t.designId,{...rows.get(t.template),name:t.name,fixed:t.intrinsicEffects});
    return [t.enemy,plan.enemies[t.enemy].role,t.template,t.designId,t.name,t.intrinsicEffects];
  }));
  const route=enemies.map(()=>({battles:1,lastBattleIsBoss:true,bossEscorts:0,enemiesPerBattle:1}));
  const fight=(game,rng,index)=>rollBattleLoot(data,game,node.id,index+1,[enemies[index]],rng,{route});
  return {data,node,fight};
}

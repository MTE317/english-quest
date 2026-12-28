import {data,master,csv} from './fixture.mjs';
import {sellPrice} from '../../../game/js/town.js';
import {dismantleFragment,dismantleFragmentCount} from '../../../game/js/workshop-materials.js';
import {dismantlePowder} from '../../../game/verification/legacy-adventure-v3/workshop.js';
const rows=[];
const decimal=n=>Math.round(n*1e6)/1e6;
for(const g of master.filter(g=>['u_almiraj_pin','u_morla_veil','u_bulk_bark','u_baruk_cinder','u_orthez_shroud'].includes(g.id))){
  const bounty=['u_almiraj_pin','u_morla_veil'].includes(g.id);
  const gear={id:g.id,rarity:'unique',enh:0},perKill=bounty?.65*.30:.12;
  let meanPowder=0;
  for(let u=2;u<=4;u++)for(let c=0;c<=2;c++)
    meanPowder+=dismantlePowder({affixes:Object.fromEntries(Array.from({length:u+c},(_,i)=>[i,1]))})/9;
  for(const dungeon of g.dungeons){
    const node=data.worldRoutes.nodes.find(n=>n.id===dungeon);
    const p=perKill*(bounty?data.worldRoutes.bountyChance/node.bounties.length:1);
    rows.push({dungeon,id:g.id,extraPerFullClear:decimal(p),extraSaleG:decimal(p*sellPrice(data,gear)),fragment:dismantleFragment(data,gear).id.replace("stone_","stone_fragment_"),
      extraFragments:decimal(p*dismantleFragmentCount(data,gear)),extraPowder:decimal(p*meanPowder)});
  }
}
csv('extra-unique-economy.csv',rows);

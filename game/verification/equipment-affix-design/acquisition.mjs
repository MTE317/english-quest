// Design-only: no changes to item instances persisted by the game.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from './live-data.mjs';
import {seededRng} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {dropRefreshPool,rollOrdinaryBattleGear} from '../../js/drop-refresh.js';
import {gearDef} from '../../js/character.js';

const live=await loadLiveData();
assert(live.balance.loot_refresh.active&&live.balance.loot_refresh.rarityFirst.enabled);
const limits=Number(process.argv[2]??1000);
assert(Number.isSafeInteger(limits)&&limits>=100);
const seeds=[0xa19746e5,0x68260b95,0x25f2afd3];
const out=new URL('./',import.meta.url);
const fresh=()=>createNewGame(live,defaultPartySpecs(live));
const round=(x,d=5)=>typeof x==='number'&&!Number.isInteger(x)?+x.toFixed(d):x;
const csv=(name,rows)=>{
 const keys=Object.keys(rows[0]), quote=x=>'"'+String(round(x??'')).replaceAll('"','""')+'"';
 writeFileSync(new URL(name,out),keys.join(',')+'\n'+rows.map(row=>keys.map(k=>quote(row[k])).join(',')).join('\n')+'\n');
};
const geom=(p,q)=>p===0?null:p===1?1:Math.ceil(Math.log1p(-q)/Math.log1p(-p));
const targetKinds=['sword','dagger','whip','staff','tome','shield','cloak','ring','necklace'];
const rarityWeights=live.balance.loot_refresh.rarityFirst.weights;
const total=rarityWeights.reduce((a,b)=>a+b,0);
const originWeight=rarityWeights.at(-1)/total,rarePlusWeight=rarityWeights.slice(2).reduce((a,b)=>a+b,0)/total;
const definitionWeights=live.balance.loot_refresh.rarityFirst.normalBattleWeights;
const battleWeight=definitionWeights.reduce((a,b)=>a+b);
const drops=[];
for(let star=1;star<=7;star++){
 const pool=dropRefreshPool(live,star),g=fresh();
 const overall=pool.reduce((sum,row)=>sum+row.weight,0);
 for(const kind of targetKinds){
  const fam=pool.find(x=>x.kind===kind);
  assert(fam,kind+' '+star);
  const id=fam.defs[0].id;
  const rng=seededRng(seeds[0]+star*613+kind.length);
  let group=0,exact=0,origin=0,exactOrigin=0,rare=0;
  for(let i=0;i<limits;i++){
   const batch=rollOrdinaryBattleGear(live,g,star,rng);
   let G=false,E=false,O=false,EO=false,R=false;
   for(const eq of batch){
    const found=gearDef(live,eq);
    if(kind==='shield'?found.slot!=='shield':kind==='cloak'?found.slot!=='cloak':found.kind!==kind)continue;
    G=true;
    E||=eq.id===id;
    O||=eq.rarity==='origin';
    EO||=eq.id===id&&eq.rarity==='origin';
    R||=['rare','epic','legendary','artifact','origin'].includes(eq.rarity);
   }
   group+=G;exact+=E;origin+=O;exactOrigin+=EO;rare+=R;
  }
  for(const [target,p,k] of [['subtype',fam.weight/overall,group],['specific',fam.weight/overall/fam.defs.length,exact],
    ['origin_subtype',fam.weight/overall*originWeight,origin],['origin_specific',fam.weight/overall/fam.defs.length*originWeight,exactOrigin],
    ['rare_plus_subtype',fam.weight/overall*rarePlusWeight,rare]]){
   const exactP=definitionWeights.reduce((z,w,i)=>z+w/battleWeight*(1-(1-p)**(2+i)),0);
   drops.push({star,kind,id,target,pool_items:fam.defs.length,sim_battles:limits,sim_wins_with_item:k,sim_probability:k/limits,analytic_per_battle:exactP,
    median_wins:geom(exactP,.5),p90_wins:geom(exactP,.9),assumptions:'normal_win_no_incense_no_named_unlimited_inventory'});
  }
 }
}
csv('acquisition-drop.csv',drops);
console.log({rows:drops.length,simRunsPerStarKind:limits});

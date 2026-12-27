// Distribution diagnosis; fixed legal gear IDs/rarity/enhancement, rerolls
// are independent hypothetical item sets, not changes to actual player gear.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture,spec} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {definitionForInstance} from '../../js/individual-equipment.js';
import {computeStats,weaponPower,spellPower} from '../../js/character.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {rollSet} from '../../js/enchantment-roll.js';
import {AFFIX_V2} from '../../js/affix-rulebook-v2.js';
import {rollCommonAffixesV4,dungeonProfileV4} from '../../js/affix-design-v4.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';
const old=liveStats(await loadLiveData({adventureV4:false})),v4=liveStats(await loadLiveData({adventureV4:false}));
v4.balance.loot_refresh.adventureV4={enabled:true};installAdventureRewardsV4(v4);
spec.jobs=defaultPartySpecs(old).map(m=>m.job);const draws=Number(process.env.STAT_DRAWS??16);
for(const star of process.argv.slice(2).map(Number)){
 const nodes=old.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star).sort((a,b)=>a.level-b.level||a.id.localeCompare(b.id));
 const node=nodes[Math.floor(nodes.length/2)],lv=Math.min(120,Math.max((star-1)*10+5,node.level));
 const {game}=fixture(old,{star,lv,ap:apByLevel[Math.min(lv,70)],offset:0,stage:2,rarities:[[2,100]],enh:[3],useful:.7},{supplies:'starter'});
 for(const mode of ['old','new']){
  const d=mode==='old'?old:v4,out=[];
  for(let draw=0;draw<draws;draw++){
   const g=structuredClone(game),seed=seedFor('v4-affix-dist',node.id,draw);
   const row={hp:0,mp:0,str:0,mag:0,dex:0,mnd:0,def:0,res:0,spd:0,weapon:0,spell:0,core:0,affixes:0};
   for(const [i,m] of g.party.entries()){
    for(const [slot,gear] of Object.entries(m.equip)){
     if(!gear)continue;
     const def=definitionForInstance(old,gear),rng=rngFor(seedFor(seed,i,slot));
     if(mode==='old'){
      const val=rollSet(old,def,'common',rng,{generation:AFFIX_V2,craftSlots:Math.max(0,RARITY_FIRST_IDS.indexOf(gear.rarity)),mul:old.balance.loot_refresh.affixMultiplier,source:'drop',captureQuality:true});
      Object.assign(gear,{affixes:val.affixes,affixOrigins:val.origins,affixContext:val.context,affixPositions:val.positions});
     }else{
      const val=rollCommonAffixesV4(def,gear.rarity,rng,{profile:dungeonProfileV4(node.id)});
      Object.assign(gear,{affixes:val.affixes,affixOrigins:val.origins,affixContext:{source:'drop',designVersion:4}});delete gear.affixPositions;
     }
     for(const id of Object.keys(gear.affixes)){row.affixes++;if(['STR','DEX','MAG','MND','HP','MP','DEF','RES','SPD'].includes(id))row.core++;}
    }
    const st=computeStats(d,m);for(const k of ['hp','mp','str','mag','dex','mnd','def','res','spd'])row[k]+=st[k]??0;
    row.weapon+=weaponPower(d,m);row.spell+=spellPower(d,m);
   }
   out.push(row);
  }
  const mean=Object.fromEntries(Object.keys(out[0]).map(k=>[k,out.reduce((s,r)=>s+r[k],0)/out.length]));
  console.log(JSON.stringify({star,mode,draws,mean}));
 }
}

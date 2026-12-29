// Diagnostic, not natural continuation. Copy a real simulation-earned town checkpoint,
// compare same authored boss and seeds: full MP vs observed-style 60% MP vs legal crafts.
// No free materials, gear, skills, G, or unlocks; full HP baseline reflects observed arrival.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {makeEncounter} from '../../js/encounter.js';
import {createBattle} from '../../js/battle.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../../js/dungeon.js';
import {applyEnemyTacticsForRun} from '../../js/enemy-tactics-rollout.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {maxHp,maxMp,gearDef} from '../../js/character.js';
import {magicStoneCatalog as catalog,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {equippedMagicStones,expeditionMagicStoneSnapshot} from '../../js/magic-stone-state.js';
import {magicStoneContext} from '../../js/magic-stone-town.js';
import {quoteMagicStoneCraft,planMagicStoneCommand} from '../../js/magic-stone-transactions.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {rngFor} from '../../../sim/balance.mjs';
const checkpoint=JSON.parse(readFileSync(process.argv[2],'utf8')),site=process.argv[3],d=await loadLiveData({fixedEquipmentPublicRelease:true});
const original=checkpoint.game, n=d.worldRoutes.nodes.find(n=>n.id===site);assert(n&&original.worldJourney.seen.includes(n.key));
const floors=d.dungeonFloors.filter(r=>r.dungeonId===site&&r.worldFixedEncounter).filter(row=>makeEncounter(d,site,row.floor,rngFor(1)).some(e=>currentEncounterRole(d,e)==='boss'));assert(floors.length);
const row=floors.at(-1),pref=[['atk_weapon_skill','atk_normal','atk_crit'],['support_shield','support_buff','proc_taunt'],['proc_bleed','status_rate','atk_normal'],['support_heal','support_mp','support_shield'],['support_buff','support_heal','support_mp'],['atk_magic','support_mp','atk_res_pierce']];
let crafted=structuredClone(original),created=[];
for(let i=0;i<original.party.length;i++){
 const m=crafted.party[i],capacity=magicStoneCapacity(m.lv),group=catalog.weaponGroup(gearDef(d,m.equip.weapon).kind),current=equippedMagicStones(crafted,m.id);
 let room=capacity-current.reduce((sum,s)=>sum+catalog.item(s.itemId).cost,0),slots=new Set(current.map(x=>x.slotIndex));
 for(let iter=0;iter<5&&room>0;iter++){
  const used=new Set(equippedMagicStones(crafted,m.id).map(x=>catalog.item(x.itemId).effectId));let found=null;
  outer:for(const effect of [...pref[i],...catalog.listEffects().filter(x=>!x.group_specific).map(x=>x.id)]){
   if(used.has(effect))continue;const def=catalog.effect(effect);
   for(const rank of ['high','mid','low']){
    const item=catalog.item(['gem',def.group_specific?group:'all',effect,rank].join('_'));if(!item||item.cost>room)continue;
    const ctx=magicStoneContext(d,crafted),recipe=ctx.recipes.get(item.itemId);
    for(let j=0;j<recipe.options.length;j++){
     const q=quoteMagicStoneCraft(crafted,ctx,{itemId:item.itemId,recipeIndex:j,qty:1});
     if(!q.affordable||crafted.gold-q.gold<2000)continue;
     const rev=crafted.magicStoneV1.revision,slotIndex=[0,1,2,3,4].find(s=>!slots.has(s));
     const c=planMagicStoneCommand(crafted,ctx,{type:'craft',itemId:item.itemId,recipeIndex:j,qty:1,requestId:'b7diag-craft-'+rev,expectedRevision:rev});
     try{
      const e=planMagicStoneCommand(c.nextGame,magicStoneContext(d,c.nextGame),{type:'equip',uid:c.result.uids[0],memberId:m.id,slotIndex,requestId:'b7diag-equip-'+(rev+1),expectedRevision:rev+1});
      crafted=e.nextGame;created.push(item.itemId);found=item;slots.add(slotIndex);break outer;
     }catch(err){if(!/容量|排他|重複|武器/.test(err.message))throw err;}
    }
   }
  }
  if(!found)break;room-=found.cost;
 }
}
const affordability=Object.fromEntries(['low','mid','high'].map(k=>[k,{n:0,affordable:0,uniqueGap:0,coreGap:0,imprintGap:0,catalystGap:0,goldGap:0}]));
const originalContext=magicStoneContext(d,original);
for(const item of catalog.listItems()){
 const v=affordability[item.rank];v.n++;
 const p=originalContext.recipes.get(item.itemId),qs=p.options.map((_,i)=>quoteMagicStoneCraft(original,originalContext,{itemId:item.itemId,recipeIndex:i,qty:1}));
 if(qs.some(q=>q.affordable))v.affordable++;
 for(const k of ['unique','core','imprint','catalyst'])if(qs.every(q=>q.materials.some(m=>m.id.startsWith('ms_'+k+'_')&&m.missing>0)))v[k+'Gap']++;
 if(qs.every(q=>original.gold<q.gold))v.goldGap++;
}
console.log(JSON.stringify({kind:'fixture',affordability,trip:checkpoint.trip,site,star:n.rank,level:original.party.map(x=>x.lv),startingGold:original.gold,startingMaterials:original.storage.materials,endingGold:crafted.gold,created,stonesBefore:original.magicStoneV1.instances.length,stonesAfter:crafted.magicStoneV1.instances.length}));
for(let i=0;i<+(process.env.DRAWS??4);i++)for(const mode of ['full','mp60','crafted']){
 const g=structuredClone(mode==='crafted'?crafted:original),seed=seedFor('earned-boss',checkpoint.trip,site,i);
 const es=makeEncounter(d,site,row.floor,rngFor(seed)),ctx={...activeWorldEnemyCombatRules(d),dungeonId:site,floor:row.floor};
 applyEnemyTacticsForRun(ctx,es);applyScopedBossBasicAttacks(ctx,es);
 for(const m of g.party){m.hp=maxHp(d,m);m.mp=Math.round(maxMp(d,m)*(mode==='mp60'?.6:1));}
 const b=createBattle(d,g,{enemies:es,seed,firstBattle:false,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
 const result=runBattle(d,g,b,seed,1,'standard',{maxQuestions:300});
 console.log(JSON.stringify({kind:'battle',mode,seed,trial:i,star:n.rank,enemies:es.map(e=>e.monsterId),...result}));
}

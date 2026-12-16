// Verification-only native route replay; never writes a master or a user save.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { expedition, legalRoute, readSnapshots } from '../difficulty-step5/replay.mjs';
import { seedFor } from '../difficulty-step5/replay-combat.mjs';

const [file,starArg,accArg,saltArg,nArg='2']=process.argv.slice(2);
const [star,accuracy,salt,n]=[starArg,accArg,saltArg,nArg].map(Number);
assert(file&&star>=1&&star<=7&&[65,80,95].includes(accuracy)&&Number.isInteger(salt)&&n>=1&&Number.isInteger(n));
const live=await loadLiveData();
assert.equal(live.balance.enemy_concept_revision,1,'current master must have concept revision 1');
const ledger=JSON.parse(readFileSync(new URL('../../../docs/design/enemy-multi-action-concepts-20261216/ledger.json',import.meta.url)));
const beforeCounts={...live.balance.enemy_action_counts};
for(const e of ledger.rows){ if(e.previousCount>1)beforeCounts[e.id]=e.previousCount;else delete beforeCounts[e.id]; }
const previous={...live,balance:{...live.balance,enemy_action_counts:beforeCounts,enemy_concept_revision:0}};
const corpus=readSnapshots(file).filter(p=>p.star===star&&!p.diary&&p.game.party.length===6);
const sites=live.worldRoutes.nodes.filter(d=>!d.pending&&d.rank===star);
const qty=(x)=>Object.values(x??{}).reduce((a,b)=>a+(Number(b)||0),0);
const inv=(g)=>({gold:g.gold,gear:g.storage?.gear?.length??0,materials:{...g.storage?.materials}});
const delta=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].map(k=>[k,(b[k]??0)-(a[k]??0)]).filter(([k,v])=>v));
function trial(data,p,site,path,seed,challenge){
  let start=null, town=null, pending=null, beforeSettle=null, initialRunGold=null;
  const resources={xp:0,ap:0,gold:0,rolledGear:0,rolledMaterials:{},battles:[]};
  let optionalStrong=0;
  const outcome=expedition(data,p,site,seed,accuracy,{route:path,challengeTargetBounty:challenge,diagnostic:{
    prepareTown(g){start=inv(g)},
    before({run,game,role}){initialRunGold??=run.snapshot?.gold-game.gold; if(role==='elite')optionalStrong++;},
    after({run,role},obs){
      resources.battles.push({dungeon:run.dungeonId,floor:run.floor,role,outcome:obs.outcome,
        hp:obs.hpAfter,mp:obs.mpAfter,hpSpent:obs.hpSpent,mpSpent:obs.mpSpent,itemsUsed:obs.itemsUsed,questions:obs.questions});
    },
    beforeSettlement({reason,run,game}){
      beforeSettle={reason,dungeon:run.dungeonId,floor:run.floor,state:run.state,gear:run.backpack?.gear?.length??0,
        materials:{...run.backpack?.materials},gold:game.gold};
    },
    settledBattle({result}){
      for(const x of result.growth??[]){resources.xp+=x.xp;resources.ap+=x.ap;}
      if(result.loot){resources.gold+=result.loot.gold??0;resources.rolledGear+=(result.loot.gear??[]).length;
        for(const x of result.loot.materials??[])resources.rolledMaterials[x.id]=(resources.rolledMaterials[x.id]??0)+x.count;}
    },
    settled({game,run}){assert.equal(run,null,'settlement did not finish');town=inv(game);}
  }});
  assert.equal(resources.battles.length,outcome.battles??0,'missing battle observations');
  if(town&&beforeSettle)assert(start,'settlement without departure');
  const retained=town&&start?{goldDelta:town.gold-start.gold,gear:town.gear-start.gear,
    materials:delta(start.materials,town.materials)}:null;
  let lost=null;
  if(outcome.wiped&&retained&&beforeSettle){
    const kept=retained.materials;
    lost={gear:beforeSettle.gear, materials:qty(beforeSettle.materials)-qty(kept),
      gold:Math.max(0,beforeSettle.gold-(start.gold-live.worldRoutes.expeditionFee))};
  }
  const {enemyIds,...summary}=outcome;
  return {...summary,optionalStrong,resources,retained,lost,departureFee:data.worldRoutes.expeditionFee,
    settlement:beforeSettle&&{dungeon:beforeSettle.dungeon,floor:beforeSettle.floor,state:beforeSettle.state}};
}
for(const site of sites){
  const strata=new Map();
  for(const p of corpus){
    const path=legalRoute(live,p.game,site);
    if(!path||(p.goldSpendable??p.game.gold)<live.worldRoutes.expeditionFee)continue;
    const key=[p.stage,p.profile,p.composition??'balanced'].join(':');
    if(!strata.has(key))strata.set(key,{p,path});
  }
  if(!strata.size){console.log(JSON.stringify({kind:'coverage',site:site.id,star,accuracy,salt,eligible:0}));continue;}
  console.log(JSON.stringify({kind:'coverage',site:site.id,star,accuracy,salt,eligible:strata.size}));
  const selected=[...strata.values()];
  for(const {p,path} of selected)for(let k=0;k<n;k++){
    const seed=seedFor(salt,site.id,p.stage,p.profile,p.composition,p.partySeed,k);
    for(const challenge of [false,true]){
      const control=trial(previous,p,site,path,seed,challenge),current=trial(live,p,site,path,seed,challenge);
      if(challenge&&!control.bountyOffers&&!current.bountyOffers)continue;
      console.log(JSON.stringify({kind:'pair',site:site.id,star,accuracy,salt,seed,stage:p.stage,profile:p.profile,
        composition:p.composition??'balanced',partySeed:p.partySeed,policy:challenge?'challenge':'normal',control,current}));
    }
  }
}

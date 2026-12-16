// Verification-only native route replay; never writes a master or a user save.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { expedition, legalRoute, readSnapshots } from '../difficulty-step5/replay.mjs';
import { maxHp, maxMp } from '../../js/character.js';
import { remaining, runBattle, seedFor } from '../difficulty-step5/replay-combat.mjs';

const [file,starArg,accArg,saltArg,nArg='2',lane='historical-policy']=process.argv.slice(2);
const [star,accuracy,salt,n]=[starArg,accArg,saltArg,nArg].map(Number);
assert(file&&star>=1&&star<=7&&[65,80,95,100].includes(accuracy)&&Number.isInteger(salt)&&n>=1&&Number.isInteger(n));
assert(['historical-policy','guard-opening','attrition-probe','late-cause'].includes(lane));
const summarizeFight=r=>Object.fromEntries(['outcome','initialDamagePct','endingKnockouts','questions','hpSpent','mpSpent','itemsUsed','guards','beforeFirstInputHpLostPct','visibleWarningInputs','warningGuardReplacements'].map(k=>[k,r[k]]));
const live=await loadLiveData();
assert.equal(live.balance.enemy_concept_revision,1,'current master must have concept revision 1');
const corpus=readSnapshots(file).filter(p=>p.star===star&&!p.diary&&p.game.party.length===6);
const sites=live.worldRoutes.nodes.filter(d=>!d.pending&&d.rank===star);
const qty=(x)=>Object.values(x??{}).reduce((a,b)=>a+(Number(b)||0),0);
const inv=(g)=>({gold:g.gold,gear:g.storage?.gear?.length??0,materials:{...g.storage?.materials}});
const delta=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].map(k=>[k,(b[k]??0)-(a[k]??0)]).filter(([k,v])=>v));
function trial(data,p,site,path,seed,challenge){
  let start=null, town=null, beforeSettle=null;
  const resources={xp:0,ap:0,gold:0,rolledGear:0,rolledMaterials:{},battles:[]};
  let optionalStrong=0, probe=null;
  const attrition=[];
  const outcome=expedition(data,p,site,seed,accuracy,{route:path,challengeTargetBounty:challenge,diagnostic:{
    prepareTown(g){start=inv(g)},
    before(ctx){
      if(ctx.role==='elite')optionalStrong++;
      if(lane==='guard-opening')return {priorityDiagnostic:{guardOpening:true}};
      if(!['attrition-probe','late-cause'].includes(lane)||!ctx.here||!['midboss','boss'].includes(ctx.role))return;
      const {data,game,battle,battleAnswerSeed}=ctx;
      const entry=remaining(data,game,battle);
      // Clone only the fight. These HP/MP resets never affect the expedition,
      // and they intentionally retain statuses, resources and equipment.
      const comparisons={};
      for(const mode of ['hp','mp','all']){
        const g=structuredClone(game), b=structuredClone(battle);
        for(const m of g.party){
          if(mode!=='mp')m.hp=maxHp(data,m);
          if(mode!=='hp')m.mp=maxMp(data,m);
        }
        const start=remaining(data,g,b);
        if(mode!=='mp')assert.equal(start.down,0);
        if(mode!=='hp')assert.equal(start.mp,start.mpMax);
        const r=runBattle(data,g,b,battleAnswerSeed,accuracy/100,p.profile);
        comparisons[mode]=summarizeFight(r);
      }
      if(lane==='late-cause'){
        // Change target selection or the timing of guard, not the initial resources.
        // A guard arm with no observed replacement is not evidence about guard efficacy.
        for(const [mode,priorityDiagnostic] of Object.entries({
          focus:{prioritizeBoss:true},
          defend:{guardOnVisibleWarning:true},
          combined:{prioritizeBoss:true,guardOnVisibleWarning:true},
        })){
          const g=structuredClone(game), b=structuredClone(battle);
          comparisons[mode]=summarizeFight(runBattle(data,g,b,battleAnswerSeed,accuracy/100,p.profile,{priorityDiagnostic}));
        }
      }
      probe={role:ctx.role,encountersBefore:ctx.encounters,entry,comparisons};
    },
    after({run,role},obs){
      if(probe){attrition.push({...probe,actual:summarizeFight(obs)});probe=null;}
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
  const {enemyIds,openingOrder,...summary}=outcome;
  return {...summary,optionalStrong,resources,retained,lost,...(['attrition-probe','late-cause'].includes(lane)?{attrition}:{}),departureFee:data.worldRoutes.expeditionFee,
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
    for(const challenge of lane==='historical-policy'?[false,true]:[false]){
      const current=trial(live,p,site,path,seed,challenge);
      if(challenge&&!current.bountyOffers&&lane==='guard-opening')continue;
      console.log(JSON.stringify({kind:'pair',site:site.id,star,accuracy,salt,seed,stage:p.stage,profile:p.profile,
        composition:p.composition??'balanced',partySeed:p.partySeed,policy:challenge?'challenge':'normal',lane,current}));
    }
  }
}

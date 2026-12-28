// Counterfactual investment on a disposable earned synthetic save; never writes input.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {loadLiveData} from '../../difficulty-design/live-data.mjs';
import {gearDef,maxHp,maxMp} from '../../../js/character.js';
import {enhanceQuote,enhance,dismantle} from '../../../js/workshop.js';
import {starStonePlan} from '../../../js/workshop-materials.js';
import {rngFor} from '../../../../sim/balance.mjs';
import {formations,prepareBenchmarkEnemies} from '../../star-winrate/measure.mjs';
import {liveStats} from '../../difficulty-step6/profiles.mjs';
import {createBattle} from '../../../js/battle.js';
import {activeWorldEnemyCombatRules} from '../../../js/dungeon.js';
import {runBattle,seedFor} from '../../difficulty-step5/replay-combat.mjs';
import {horizonAllowance} from '../../../js/horizon-skill-refresh.js';
const [file,key='map20-continuation-1-a.checkpoint.json']=process.argv.slice(2);
const source=JSON.parse(gunzipSync(readFileSync(file)))[key];assert(source?.game&&source.trip);
const live=await loadLiveData(),d=liveStats(live);
const node=d.worldRoutes.nodes.find(n=>n.id==='map20_void_core');
assert(node&&source.game.cleared[node.id]>0);
const battles=process.env.BATTLE_DIAGNOSTIC==='1'?formations(d,node,12,93113).boss:[];
const rules=activeWorldEnemyCombatRules(live);
const gearRows=g=>g.party.flatMap((m,i)=>Object.entries(m.equip).filter(([,v])=>v).map(([slot,v])=>({i,slot,gear:v,star:gearDef(d,v)?.star??0})));
const stoneStock=g=>Object.fromEntries(Object.entries(g.storage.materials).filter(([k])=>k.startsWith('enhancement_stone_star_')));
const counts=g=>{const x={};for(const r of gearRows(g))x[r.gear.enh]=(x[r.gear.enh]??0)+1;return x};
const slots=['weapon','body','head','arm','offhand','accessory1','accessory2','cloak'];
function state(g){return {gold:g.gold,inventory:g.storage.gear.length,stones:stoneStock(g),equipped:counts(g),equippedCount:gearRows(g).length,weapons:gearRows(g).filter(r=>r.slot==='weapon').map(r=>r.gear.enh),unusedAP:g.party.map(m=>m.ap),gearStar:gearRows(g).reduce((n,r)=>(n[r.star]=(n[r.star]??0)+1,n),{})}}
for(const mode of ['baseline','currentStones','allSpareDismantled','allSpareWeaponOnly']){
 const g=structuredClone(source.game),rng=rngFor(91283),before=state(g);
 let salvage=0,spent=0,enhancements=0;
 if(mode.startsWith('allSpare')){
   const ids=new Set(gearRows(g).map(x=>x.gear.uid));
   for(const gear of [...g.storage.gear]){
    assert(!ids.has(gear.uid),'equipped item present in storage');
    dismantle(d,g,gear,rng);salvage++;
   }
 }
 const afterSalvage=state(g);
 if(mode!=='baseline'){
  // Actual enhancement, pass across slots prioritizing major weapon and body, no
  // arbitrary grants; leave 10% liquid reserve for future supplies.
  const reserve=Math.ceil(before.gold*.1);
  for(let pass=0;pass<10;pass++){
   let progress=false;
   for(const slot of mode==='allSpareWeaponOnly'?['weapon']:slots)for(const x of gearRows(g).filter(x=>x.slot===slot).sort((a,b)=>b.star-a.star||a.i-b.i)){
     const q=enhanceQuote(d,g,x.gear);if(!q?.unlocked||!q.stone?.star||q.mana?.missing||g.gold-q.price<reserve||starStonePlan(g,q.stone).missing)continue;
     const old=x.gear.enh,oldGold=g.gold;enhance(d,g,x.gear,rng);
     assert(x.gear.enh===old+1&&g.gold>=reserve);spent+=oldGold-g.gold;enhancements++;progress=true;
   }
   if(!progress)break;
  }
 }
 const blockers={gold:0,stones:0,both:0,fullOrNotEnhanceable:0,facility:0,canAfford:0};
 const next=[];
 for(const x of gearRows(g)){
   const q=enhanceQuote(d,g,x.gear);
   if(!q?.row){blockers.fullOrNotEnhanceable++;continue}
   if(!q.unlocked){blockers.facility++;continue}
   assert(q.stone.star&&!q.mana,'old workshop payment');
   const goldMissing=g.gold<q.price,stoneMissing=starStonePlan(g,q.stone).missing;
   const reason=goldMissing?(stoneMissing?'both':'gold'):(stoneMissing?'stones':'canAfford');
   blockers[reason]++;next.push({slot:x.slot,star:x.star,enh:x.gear.enh,price:q.price,stoneCount:q.stone.count,missing:stoneMissing,reason});
 }
 console.log(JSON.stringify({type:'investment',mode,sourceTrip:source.trip,sourceLv:g.party[0].lv,before,afterSalvage,after:state(g),salvage,spent,enhancements,blockers,next}));
 if(mode!=='currentStones')for(const row of battles)for(const acc of [1,.8]){
  const fixture=structuredClone(g),seed=seedFor('earned-upgrade',row.seed);
  for(const m of fixture.party){m.hp=maxHp(live,m);m.mp=maxMp(live,m);}
  const b=createBattle(live,fixture,{enemies:prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:node.id,floor:row.floor}),seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(live,fixture)??null});
  globalThis.__championMemo=true;
  const r=runBattle(live,fixture,b,seed,acc,'standard',{maxQuestions:300,priorityDiagnostic:{guardOnVisibleWarning:true,explicitTaunt:true}});
  globalThis.__championMemo=false;
  console.log(JSON.stringify({type:'battle',mode,seed,acc,outcome:r.outcome,q:r.questions,correct:r.correct,rounds:r.rounds,hp:r.hpRemainingPct,mp:r.mpRemainingPct,ko:r.endingKnockouts,items:r.itemsUsed}));
 }
}

// Reproducible exact main combat/data; fixture only, no saves or live effects.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,makeGear,canEquip} from '../../js/character.js';
import {loadLiveData} from './live-data.mjs';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {makeEncounter} from '../../js/encounter.js';
import {rngFor} from '../../../sim/balance.mjs';
import {normalOnHitRates} from '../../js/on-hit-status.js';

const url=new URL('../../js/battle.js?measure-status-stacking',import.meta.url);
const hook=registerHooks({load(u,ctx,next){
 if(u!==url.href)return next(u,ctx);
 let source=readFileSync(url,'utf8');
 const inject=(needle,replacement)=>{
  assert.equal(source.split(needle).length,2,needle);
  source=source.replace(needle,replacement);
 };
 // Count opportunities at the same point the engine decides a status skip.
 inject('  if (enemy.hp <= 0 || skip) {', `  if(enemy.hp>0)b.measuredEnemyTurns=(b.measuredEnemyTurns??0)+1;
  if(skip)b.measuredStops=(b.measuredStops??0)+1;
  if(enemy.boss && enemy.hp>0)b.measuredBossTurns=(b.measuredBossTurns??0)+1;
  if(enemy.boss && skip)b.measuredBossStops=(b.measuredBossStops??0)+1;
  if (enemy.hp <= 0 || skip) {`);
 // A nonproduction branch for exactly one probe arm: independent source model.
 inject("mode:rules?'additive':'maximum'","mode:rules?(b.independentProbe?'independent':'additive'):'maximum'");
 // Candidate only: on a boss, the strongest source behaves as before; lower-rate
 // independent ailments still roll, with half rate. No restriction on normal enemies.
 inject('      for(const rate of rates)inflictByActor(data,game,b,i,e,rate,cm);',`      const best=rates.reduce((max,row)=>!max || row[1]>max[1]?row:max,null);
      for(const rate of rates){
        let value=rate[1];
        if(b.enemies[e].boss){
          if(b.bossCapProbe){const single=Math.max(...sources.filter(x=>x[0]===rate[0]).map(x=>x[1]));
            value=Math.min(value,single+.02);}
          if(b.secondaryHalfProbe&&rate!==best)value*=.5;
        }
        inflictByActor(data,game,b,i,e,[rate[0],value],cm);
      }`);
 return {format:'module',source,shortCircuit:true};
}});
let B;
try { B=await import(url.href); } finally {hook.deregister();}
const {createBattle,nextTurn,prepareQuizAction,resolvePending,setPending,actionOptions,collectBattleHits}=B;
const data=await loadLiveData();
const n=Number(process.argv[2]??32);
assert(Number.isSafeInteger(n)&&n>0);
const seed=i=>Math.imul(i+1,0x9e3779b9)>>>0;
const sites=[[1,6,'map1_well'],[3,14,'map2_forest_king_gate'],[5,27,'map4_thundercrest'],[7,46,'map5_sector_zero']];
const candidateConfig={...data.affixV2.randomOnHit,targets:[...data.affixV2.randomOnHit.targets,'paralysis','stun','sleep','silence']};
const result=[];
function stats(sources){
 return Object.fromEntries(['maximum','additive','independent'].map(mode=>[mode,Object.fromEntries(normalOnHitRates(sources,{
  mode,singleCap:.5,defaultCap:.15,caps:{poison:.20,burn:.20}
 }))]));
}
const selectedStars=process.argv[3]?.split(',').map(Number)??sites.map(([star])=>star);
for(const [star,lv,site] of sites.filter(([star])=>selectedStars.includes(star))){
 const equipDefs=dropRefreshPool(data,star).flatMap(x=>x.defs);
 const node=data.worldRoutes.nodes.find(n=>n.id===site);
 const bossFloor=data.dungeonFloors.find(x=>x.dungeonId===site&&x.worldFixedEncounter?.boss===node.bossId);
 const normalFloor=data.dungeonFloors.find(x=>x.dungeonId===site&&x.worldEncounter?.formation);
 assert(bossFloor&&normalFloor,site);
 const g=createNewGame(data,defaultPartySpecs(data));
 for(const m of g.party){
  m.lv=lv;
  const put=(slot, filter)=>{
   for(const def of equipDefs.filter(filter)){
    const gear=makeGear(g,def.id,{enh:slot==='weapon'?3:0,rarity:'rare',effectSchema:2,affixGeneration:2,affixContext:{onHitAffixGeneration:1}});
    if(canEquip(data,m,slot,gear).ok){m.equip[slot]=gear;return;}
   }
   assert.fail(m.job+' '+slot);
  };
  put('weapon',x=>x.slot==='weapon'&&x.kind===data.jobsById.get(m.job).startWeapon);
  for(const slot of ['accessory1','accessory2'])put(slot,x=>x.slot==='accessory');
  for(const slot of ['head','arm','body'])put(slot,x=>x.slot===slot);
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 }
 for(const [isBoss,floor] of [[false,normalFloor],[true,bossFloor]]){
  const formation=Array.from({length:n},(_,i)=>makeEncounter(data,site,floor.floor,rngFor(seed(i)^0xcbe91111),
    {boss:isBoss,season:'spring',elites:false}));
  for(const effect of (process.argv[4]?.split(',')??['soft','paralysis','stun','sleep','silence'])){
   const game=structuredClone(g);
   const d=effect==='soft'?data:{...data,affixV2:{...data.affixV2,randomOnHit:candidateConfig}};
   const set=(gear,key,value)=>{
    const id='STATUS_ON_HIT:'+key;
    gear.affixes={[id]:value}; gear.affixOrigins={[id]:'common'};
   };
   for(const m of game.party){
    set(m.equip.weapon,effect==='soft'?'poison':effect,effect==='soft'?8:4);
    set(m.equip.accessory1,effect==='soft'?'poison':effect,effect==='soft'?5:2);
    set(m.equip.accessory2,effect==='soft'?'burn':effect,effect==='soft'?5:2);
   }
   for(const mode of effect==='soft'?['maximum','additive','independent','boss_secondary_half','boss_per_status_cap']:['additive']){
    const totals={wins:0,questions:0,rounds:0,enemyActions:0,stops:0,bossTurns:0,bossStops:0,applied:0,burn:0,damage:0};
    for(let i=0;i<n;i++){
     const play=structuredClone(game);
     const b=createBattle(d,play,{enemies:structuredClone(formation[i]),seed:seed(i),onHitStackingGeneration:mode==='maximum'?0:1});
     const answer=rngFor(seed(i)^0xfea7864f);
     b.independentProbe=mode==='independent';
     b.secondaryHalfProbe=mode==='boss_secondary_half';
     b.bossCapProbe=mode==='boss_per_status_cap';
     const observe=call=>{
      let ret;
      for(const h of collectBattleHits(b,()=>{ret=call();}))
        if(h.target.side==='ally')totals.damage+=h.damage??0;
      return ret;
     };
     let asked=0;
     while(!b.result&&asked<180){
      const turn=observe(()=>nextTurn(d,play,b));
      if(!turn)break;
      if(!observe(()=>prepareQuizAction(d,play,b)))continue;
      const idx=b.turn.i, target=b.enemies.findIndex(e=>e.hp>0&&!e.statuses.petrify);
      if(target<0)break;
      const a=actionOptions(d,play,b,idx).landing??{type:'attack',target};
      setPending(b,a,{wordId:'stacking-verification'});
      observe(()=>resolvePending(d,play,b,answer()<.8));
      asked++;
     }
     totals.enemyActions+=b.measuredEnemyTurns??0;totals.stops+=b.measuredStops??0;
     totals.bossTurns+=b.measuredBossTurns??0;totals.bossStops+=b.measuredBossStops??0;
     totals.questions+=asked;totals.rounds+=b.round;totals.wins+=+(b.result==='win');
     totals.applied+=b.enemies.reduce((a,e)=>a+(e.statusHits?.[effect==='soft'?'poison':effect]??0),0);
     totals.burn+=b.enemies.reduce((a,e)=>a+(e.statusHits?.burn??0),0);
    }
    result.push({star,site,isBoss,effect,mode,n,...totals});
   }
  }
 }
 console.error('finished ★'+star);
}
console.log(JSON.stringify({supports:{sameMixed:stats([['poison',.08],['poison',.05],['burn',.05]]),
  dual:stats([['poison',.08],['poison',.08],['poison',.05],['poison',.05]])},results:result},null,2));

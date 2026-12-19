import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture,formations,prepareBenchmarkEnemies,profiles,spec} from '../star-winrate/measure.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {battleMaxHp,collectBattleHits,createBattle,nextTurn,prepareQuizAction,setPending,resolvePending} from '../../js/battle.js';
import {gearDef,canEquip,maxHp,maxMp,computeStats} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';
const live=await loadLiveData(),data=liveStats(live),rules=activeWorldEnemyCombatRules(live);

import {defaultPartySpecs} from '../../js/game-state.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
spec.jobs=defaultPartySpecs(data).map(m=>m.job);
const arg=JSON.parse(process.env.GAP_ARGS??'{}');
const stars=arg.stars??[1,2,3,4,5,6,7], rates=arg.rates??[65,80,95], arms=arg.arms??['base'], pols=arg.pols??['normal','standard'], forms=arg.forms??4, repeat=arg.repeat??1, salt=arg.salt??7601;
const groups=new Map(),cache=new Map();
const fields=['n','wins','timeout','turn','q','enemy0','enemyBefore','initial','openingKO','ko','guards','statuses','lossAcc','restHp','restMp','hpSpent','mpSpent'];
function rec(key,row){let r=groups.get(key);if(!r){r=Object.fromEntries(fields.map(x=>[x,0]));groups.set(key,r);} for(const k of Object.keys(row))r[k]+=row[k];}
function fixtureFor(star,gearStar, rarity=0, enh=0) {
 const k=[star,gearStar,rarity,enh].join(':');if(cache.has(k))return cache.get(k);
 const p=profiles.find(p=>p.star===star&&p.stage===1),lv=Math.max(1,(star-1)*10+1);
 const g=fixture(data,{...p,lv,offset:gearStar-star,rarities:[[rarity,100]],enh:[enh],useful:0},{supplies:'starter-budget'}).game;
 assert.deepEqual(g.party.map(m=>m.job),spec.jobs);
 for(const m of g.party)for(const [slot,item] of Object.entries(m.equip))if(item) assert(canEquip(data,m,slot,item).ok);
 cache.set(k,g);return g;
}
function setup(star,gearStar,part='all',rarity=0,enh=0) {
 const alt=fixtureFor(star,gearStar,rarity,enh),g=structuredClone(fixtureFor(star,part==='all'?gearStar:Math.max(1,star-2),rarity,enh));
 const use=part==='armor'?['body','head','arm','offhand']:part==='weapon'?['weapon']:[];
 for(const [i,m] of g.party.entries()){
  for(const slot of use)m.equip[slot]=structuredClone(alt.party[i].equip[slot]);
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  assert(equipmentWeight(data,m).ok);
  for(const [slot,it] of Object.entries(m.equip))if(it)assert(canEquip(data,m,slot,it).ok);
 }
 return g;
}
function enemySet(node,f,role,arm){
 const foes=prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor});
 if(arm.startsWith('speed')&&role==='normal'){const fast=foes.reduce((a,b)=>a.spd>=b.spd?a:b);fast.spd=Math.round(fast.spd*Number(arm.slice(5)));}
 if(arm==='extra'&&role==='normal'){
   const fast=foes.filter(e=>!e.boss&&!e.eliteId&&!(e.actionCount>1)).sort((a,b)=>b.spd-a.spd)[0];
   if(fast)fast.actionCount=2;
 }
 if(arm==='power1.25'){for(const e of foes){e.str=Math.round(e.str*1.25);e.mag=Math.round(e.mag*1.25);}}
 return foes;
}
function naturalNormal(g,b,seed,acc){
 const answers=rngFor(seed^0x5f3759df);
 let q=0,ticks=0,guards=0,enemyActions=0,enemiesBeforeFirstAlly=0,initialHpLost=0,beforeFirstInputKnockouts=0,knockouts=0,incapacitations=0,hpSpent=0,mpSpent=0;
 const hpMax=g.party.reduce((a,m,i)=>a+battleMaxHp(data,g,b,i),0),mpMax=g.party.reduce((a,m)=>a+maxMp(data,m),0);
 let first=false;
 const track=(fn)=>{const hp=g.party.map(m=>m.hp),mp=g.party.map(m=>m.mp);const r=b.round,v=fn();for(const [i,m] of g.party.entries()){const lost=Math.max(0,hp[i]-m.hp);hpSpent+=lost;mpSpent+=Math.max(0,mp[i]-m.mp);if(r<=1||!first)initialHpLost+=lost;if(hp[i]>0&&m.hp<=0){knockouts++;if(!first)beforeFirstInputKnockouts++;}}return v};
 while(!b.result&&q<200&&ticks++<1400){
  if(!track(()=>nextTurn(data,g,b,{onEnemyAction:()=>{enemyActions++;if(!first)enemiesBeforeFirstAlly++;}})))break;
  if(!track(()=>prepareQuizAction(data,g,b))){incapacitations++;continue;}
  const target=b.enemies.findIndex(e=>e.hp>0);if(target<0)break;
  first=true;setPending(b,{type:'attack',target},{wordId:'eq760-readonly'});
  track(()=>resolvePending(data,g,b,answers()<acc));q++;
 }
 return {questions:q,rounds:b.round,outcome:b.result==='win'?'win':b.result==='lose'?'loss':'timeout',guards,enemyActions,enemiesBeforeFirstAlly,initialDamagePct:100*initialHpLost/hpMax,beforeFirstInputKnockouts,knockouts,incapacitations,hpSpent,mpSpent,hpRemainingPct:100*g.party.reduce((a,m)=>a+m.hp,0)/hpMax,mpRemainingPct:100*g.party.reduce((a,m)=>a+m.mp,0)/mpMax};
}
for(const star of stars){
 let sites=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
 if(arg.siteMask)sites=sites.filter(n=>arg.siteMask.some(z=>n.id.includes(z)));
 if(arg.maxSites)sites=sites.slice(0,arg.maxSites);
 const gaps=arg.gaps??[0,1,2].filter(z=>star>z);
 for(const node of sites)for(const [role,all] of Object.entries(formations(data,node,forms,salt))){
  if(arg.roles&&!arg.roles.includes(role))continue;
  for(const [fIndex,f] of all.entries())for(let k=0;k<repeat;k++){
   const seed=seedFor('eq760-gap',salt,node.id,role,fIndex,k);
   for(const gap of gaps)if(star>gap)for(const arm of arms)for(const policy of pols)for(const rate of rates)for(const part of (arg.parts??['all'])){
    const g=setup(star,star-gap,part,arg.rarity??0,arg.enh??0),foes=enemySet(node,f,role,arm);
    const b=createBattle(data,g,{enemies:foes,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
    let statuses=0;
    const r=policy==='normal'?naturalNormal(g,b,seed,rate/100):runBattle(data,g,b,seed,rate/100,'standard',{maxQuestions:200,priorityDiagnostic:{},onStatusEnter:({side})=>{if(side==='ally')statuses++}});
    const row={n:1,wins:+(r.outcome==='win'),timeout:+(r.outcome==='timeout'),turn:r.rounds,q:r.questions,enemy0:+(!r.enemyActions),enemyBefore:+(r.enemiesBeforeFirstAlly>0),initial:r.initialDamagePct,openingKO:r.beforeFirstInputKnockouts,ko:r.knockouts,guards:r.guards,statuses,hpSpent:r.hpSpent,mpSpent:r.mpSpent,restHp:r.hpRemainingPct,restMp:r.mpRemainingPct};
    rec([star,role,gap,policy,rate,arm,part].join(':'),row);
    if(arg.perSite)rec([star,role,gap,policy,rate,arm,part,node.id].join(':'),row);
   }
  }
 }
 console.log('STAR',star,sites.length);
}
const summary=[...groups.entries()].filter(([k])=>!arg.lossOnly||k.split(':')[2]==='2').map(([key,r])=>[key,...['n','wins','timeout','enemy0','enemyBefore','openingKO','guards','q','initial','ko','statuses','hpSpent','mpSpent','restHp','restMp'].map(k=>+r[k].toFixed(2))]);
console.log(JSON.stringify({jobs:spec.jobs,salt,cols:['key','n','wins','timeout','enemy0','enemyBefore','openingKO','guards','q','initial','ko','statuses','hpSpent','mpSpent','restHp','restMp'],summary}));

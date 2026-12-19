import assert from 'node:assert/strict';

import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
// Guarded alternative formulas in memory; no tracked source file is edited.
const battleURL=new URL('../../js/battle.js',import.meta.url).href;
registerHooks({load(url,ctx,next){
 const r=next(url,ctx);if(url!==battleURL)return r;
 let s=readFileSync(fileURLToPath(url),'utf8');
 const add=(old,value)=>{assert.equal(s.split(old).length,2,'changed combat seam');s=s.replace(old,value)};
 const cap='const nightLv=(a,d,k)=>k===0?1:Math.pow(k,Math.max(-15,Math.min(15,a-d)));';
 add('function attackDamage(',cap+'\nfunction attackDamage(');
 const calc='Math.round(total * outgoingPenalty * (split ? 1 : finalDamageMultiplier(data,game,b,i,skill,kind)))';
 const hit='return { damage: '+calc;
 add(hit,`const n=b.night13; if(n){const gd=Math.max(0,n.star-Number(wdef?.star??1)); const gearBased=(base==='weapon'&&!qigong)||base==='mag'; total*=nightLv(m.lv,enemy.lv,n.lvFactor)*(gearBased?(gd>=2?n.weap2:gd>=1?n.weap1:1):1); n.seen++;}
  const nightDamage=${calc}; if(n&&selectedNormal&&!reaction&&!offhand&&!skill)n.plain.push(nightDamage/enemy.maxHp);
  return { damage: nightDamage`);
 const incoming='const remaining=coverEligible&&t===original ? absorbCompanionGuard';
 add(incoming,`const n=b.night13;
    if(n){
      const parts=[['body',.5],['head',.25],['arm',.25]].flatMap(([slot,wt])=>target.equip[slot]?[[(gearDef(data,target.equip[slot])?.star??1),wt]]:[]);
      const weighted=parts.length?parts.reduce((x,[s,w])=>x+s*w,0)/parts.reduce((x,[s,w])=>x+w,0):1;
      const g=Math.max(0,n.star-weighted);
      const armored=g>=2?n.arm2:g<=0?1:g<=1?1+(n.arm1-1)*g:n.arm1+(n.arm2-n.arm1)*(g-1);
      dmg*=nightLv(enemy.lv,target.lv,n.lvFactor)*armored;
      const max=battleMaxHp(data,game,b,t); if(dmg>0&&max>0)n.incoming.push({ratio:dmg/max,full:target.hp>=max,magic:!!magic});
    }
    ${incoming}`);
 return {...r,source:s};
}});
const [{battleMaxHp,collectBattleHits,createBattle,nextTurn,prepareQuizAction,setPending,resolvePending},{runBattle,seedFor}]=await Promise.all([import('../../js/battle.js'),import('../difficulty-step5/replay-combat.mjs')]);
const [{liveStats},{fixture,formations,prepareBenchmarkEnemies,profiles,spec},{activeWorldEnemyCombatRules},{rngFor},{loadLiveData},{gearDef,canEquip,maxHp,maxMp,computeStats},{equipmentWeight},{defaultPartySpecs},{horizonAllowance}]=await Promise.all([import('../difficulty-step6/profiles.mjs'),import('../star-winrate/measure.mjs'),import('../../js/dungeon.js'),import('../../../sim/balance.mjs'),import('../difficulty-design/live-data.mjs'),import('../../js/character.js'),import('../../js/equipment-weight.js'),import('../../js/game-state.js'),import('../../js/horizon-skill-refresh.js')]);
// Always use published battle settings, rather than preview-only combat revisions.
const live=await loadLiveData(),data=liveStats(live),rules=activeWorldEnemyCombatRules(live);

spec.jobs=defaultPartySpecs(data).map(m=>m.job);
const arg=JSON.parse(process.env.GAP_ARGS??'{}');
assert([undefined, 'battle', 'probe'].includes(arg.mode), 'unknown experiment');
const stars=arg.stars??[1,2,3,4,5,6,7], rates=arg.rates??[65,80,95], arms=arg.arms??['base'], pols=arg.pols??['normal','standard'], forms=arg.forms??4, repeat=arg.repeat??1, salt=arg.salt??7601;
const groups=new Map(),cache=new Map(),skips=new Map();
const rulesByArm={base:[0,1,1,1,1],tempo125:[0,1,1,1,1],level:[1.025,1,1,1,1],star:[0,.92,.55,1.08,1.35],weaponOnly:[0,.92,.55,1,1],armorOnly:[0,1,1,1.08,1.35],combined:[1.015,.95,.65,1.05,1.25]};
function configure(b, star, arm) {
 const [lvFactor,weap1,weap2,arm1,arm2]=rulesByArm[arm];
 b.night13={star,lvFactor,weap1,weap2,arm1,arm2,seen:0,plain:[],incoming:[]};
}
assert(stars.every(s=>Number.isInteger(s)&&s>=1&&s<=7)&&rates.every(r=>[65,80,95,100].includes(r))&&Number.isInteger(forms)&&forms>0&&Number.isInteger(repeat)&&repeat>0);
const fields=['n','wins','timeout','turn','q','enemy0','enemyBefore','initial','openingKO','ko','guards','statuses','restHp','restMp','hpSpent','mpSpent'];
function rec(key,row){let r=groups.get(key);if(!r){r=Object.fromEntries(fields.map(x=>[x,0]));groups.set(key,r);} for(const k of Object.keys(row))r[k]+=row[k];}
function fixtureFor(star,gearStar, rarity=0, enh=0, playerLv=0) {
 const k=[star,gearStar,rarity,enh,playerLv].join(':');if(cache.has(k))return cache.get(k);
 const p=profiles.find(p=>p.star===star&&p.stage===1),lv=playerLv||Math.max(1,(star-1)*10+1);
 const g=fixture(data,{...p,lv,offset:gearStar-star,rarities:[[rarity,100]],enh:[enh],useful:0},{supplies:'starter-budget'}).game;
 assert.deepEqual(g.party.map(m=>m.job),spec.jobs);
 for(const m of g.party)for(const [slot,item] of Object.entries(m.equip))if(item) assert(canEquip(data,m,slot,item).ok);
 cache.set(k,g);return g;
}
function setup(star,gearStar,part='all',rarity=0,enh=0,playerLv=0) {
 const alt=fixtureFor(star,gearStar,rarity,enh,playerLv),g=structuredClone(fixtureFor(star,part==='all'?gearStar:Math.max(1,star-2),rarity,enh,playerLv));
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
 if(arm==='power1.25'){for(const e of foes){e.str=Math.round(e.str*1.25);e.mag=Math.round(e.mag*1.25);}}
 if(arm==='tempo125'&&role==='normal'){
   for(const e of foes){ e.str=Math.round(e.str*1.25); e.mag=Math.round(e.mag*1.25); }
   const fast=foes.reduce((a,b)=>a.spd>=b.spd?a:b);
   fast.spd=Math.round(fast.spd*1.45);
 }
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

if (arg.mode !== 'probe') {
for(const star of stars){
 let sites=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
 if(arg.siteMask)sites=sites.filter(n=>arg.siteMask.some(z=>n.id.includes(z)));
 if(arg.maxSites)sites=sites.slice(0,arg.maxSites);
 const gaps=arg.gaps??[0,1,2].filter(z=>star>z);
 for(const node of sites)for(const [role,all] of Object.entries(formations(data,node,forms,salt))){
  if(arg.roles&&!arg.roles.includes(role))continue;
  for(const [fIndex,f] of all.entries())for(let k=0;k<repeat;k++){
   const seed=seedFor('eq760-gap',salt,node.id,role,fIndex,k);
   for(const gap of gaps)if(star>gap)for(const arm of arms)for(const policy of pols)for(const rate of rates)for(const part of (arg.parts??['all']))for(const delta of (arg.levels??[0])){
    const foes=enemySet(node,f,role,arm);
    const playerLv=Math.max(...foes.map(e=>e.lv))-delta; // strongest level in the formation
    const cell=[star,role,gap,policy,rate,arm,part,delta];
    if(playerLv<Math.max(1,(star-gap-1)*10)){const key=cell.join(':');skips.set(key,(skips.get(key)??0)+1);continue;}
    const g=setup(star,star-gap,part,arg.rarity??0,arg.enh??0,playerLv);
    const b=createBattle(data,g,{enemies:foes,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
    configure(b,star,arm);
    let statuses=0;
    const r=policy==='normal'?naturalNormal(g,b,seed,rate/100):runBattle(data,g,b,seed,rate/100,'standard',{maxQuestions:200,priorityDiagnostic:{},onStatusEnter:({side})=>{if(side==='ally')statuses++}});
    if(policy!=='normal')assert.equal(r.correct,r.questions,'answer condition');
    if(arg.raw)console.log(JSON.stringify({schema:'night13-native-v1',cell,site:node.id,formation:fIndex,seed,partyLevel:playerLv,enemyLevels:foes.map(e=>e.lv),nativeRuleHooks:b.night13.seen,outcome:r.outcome,questions:r.questions,rounds:r.rounds,enemyActions:r.enemyActions,knockouts:r.knockouts,hpSpent:r.hpSpent,mpSpent:r.mpSpent,restHp:r.hpRemainingPct,restMp:r.mpRemainingPct,normalHitVsMaxHP:b.night13.plain,incomingPreCoverVsMaxHP:b.night13.incoming}));
    // Ally status application is instrumented for the standard policy only.
    const row={n:1,wins:+(r.outcome==='win'),timeout:+(r.outcome==='timeout'),turn:r.rounds,q:r.questions,enemy0:+(!r.enemyActions),enemyBefore:+(r.enemiesBeforeFirstAlly>0),initial:r.initialDamagePct,openingKO:r.beforeFirstInputKnockouts,ko:r.knockouts,guards:r.guards,statuses,hpSpent:r.hpSpent,mpSpent:r.mpSpent,restHp:r.hpRemainingPct,restMp:r.mpRemainingPct};
    rec(cell.join(':'),row);
    if(arg.perSite)rec([...cell,node.id].join(':'),row);
   }
  }
 }
 console.log('STAR',star,sites.length);
}
const summary=[...groups.entries()].filter(([k])=>!arg.lossOnly||k.split(':')[2]==='2').map(([key,r])=>[key,...['n','wins','timeout','enemy0','enemyBefore','openingKO','guards','q','initial','ko','statuses','hpSpent','mpSpent','restHp','restMp'].map(k=>+r[k].toFixed(2))]);
console.log(JSON.stringify({jobs:spec.jobs,salt,blockedByRequiredLevel:Object.fromEntries(skips),cols:['key','n','wins','timeout','enemy0','enemyBefore','openingKO','guards','q','initial','ko','statuses','hpSpent','mpSpent','restHp','restMp'],summary}));

}

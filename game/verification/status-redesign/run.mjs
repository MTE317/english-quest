import {grantFixtureArenaJobs} from '../job-arena/fixtures.mjs';
// Run ONLY after patch-engine.py in scratch. Published runtime remains unchanged.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,profiles,spec,formations,prepareBenchmarkEnemies,makeFixtureGear} from '../star-winrate/measure.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeEnemy,createBattle,allyStatusChance,enemyStatusChance,actionOptions,prepareQuizAction,nextTurn,resolvePending,setPending,targetKind,curedBy,rand,battleStats,finishBattle,
 statusBaseRateFor,statusProbeInflict,statusProbeAllyStart,statusProbeBleed,statusProbeTick,statusProbeBlocked,statusProbeForced,statusProbeEnemyTurn,statusProbeAttackDamage,statusProbeDoom,statusProbeHeal,statusProbeEnemyDebuff,canAct,enemyCanAct} from '../../js/battle.js';
import {canEquip,affixSum,maxHp,maxMp,gearDef} from '../../js/character.js';
import {definitionForInstance} from '../../js/individual-equipment.js';
import {commonAffixV2Candidates,affixV2CommonBasis,affixV2Sample,effectFamily} from '../../js/affix-rulebook-v2.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
assert(existsSync(new URL('../../../.status-design-scratch',import.meta.url)));
const candidate=JSON.parse(readFileSync(new URL('candidate.json',import.meta.url)));
const [mode='probe',out='results.json',shardArg='0',shardsArg='1',nArg='8']=process.argv.slice(2);
const [shard,shards,n]=[shardArg,shardsArg,nArg].map(Number);
const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin),rules=activeWorldEnemyCombatRules(d);
spec.jobs=defaultPartySpecs(d).map(m=>m.job);
const originalCures=new Map([...d.statusEffects].map(([id,st])=>[id,st.cure]));
const ids=[...d.statusEffects.keys()];
const arms=['baseline','fixed','candidate'];
function configure(arm){
 d.statusDesignFixedResistance=arm!=='baseline';
 d.statusDesign=arm==='candidateB'?{...candidate,...candidate.variantB}:arm==='candidate'?candidate:null;
 for(const [id,st] of d.statusEffects){
  const extra=arm.startsWith('candidate')?candidate.extraCures[id]??[]:[];
  const base=originalCures.get(id);
  st.cure=Array.isArray(base)?[...base,...extra]:[base,...extra].join('・');
 }
}
const fixtures=new Map();
function profile(star,stage=2){return profiles.find(x=>x.star===star&&x.stage===stage)}
function baseGame(star,stage=2){const key=star+':'+stage;if(!fixtures.has(key))fixtures.set(key,fixture(d,profile(star,stage),{supplies:'shop'}).game);return structuredClone(fixtures.get(key));}
function heal(g){for(const m of g.party){m.hp=maxHp(d,m);m.mp=maxMp(d,m);m.persist=[];m.persistState={};}}
const sourceDefs=new Map();
function defs(star){if(!sourceDefs.has(star))sourceDefs.set(star,[...new Map(Array.from({length:star},(_,i)=>dropRefreshPool(d,i+1).flatMap(x=>x.defs)).flat().map(x=>[x.id,x])).values()]);return sourceDefs.get(star);}
function replaceAffix(member, gear, key, pos=.75){
 if(!gear?.affixes||!Object.keys(gear.affixes).length)return false;
 const def=definitionForInstance(d,gear);
 const row=commonAffixV2Candidates(d,def).find(x=>x.id===key);
 if(!row||!row.numeric)return false;
 const family=effectFamily(key),existing=Object.keys(gear.affixes);
 const old=existing.find(k=>effectFamily(k)===family)??existing.find(k=>!['STATUS_RATE','DOT_POWER','STATUS_RES','ALL_STATUS_RES'].includes(effectFamily(k)))??existing[0];
 if(old===key)return true;
 if(old==null)return false;
 const basis=affixV2CommonBasis(d,def,row,'common'),v=affixV2Sample(basis,()=>pos,d.balance.loot_refresh.affixMultiplier);
 delete gear.affixes[old];delete gear.affixOrigins[old];if(gear.affixPositions)delete gear.affixPositions[old];
 gear.affixes[key]=v;gear.affixOrigins[key]='common';if(basis.max>basis.min)(gear.affixPositions??={})[key]=pos;
 return true;
}
function specialized(g,star,id,kind,all=false){
 const ms=all?g.party:[g.party[0]];
 let changes=0,fixedIds=[];
 for(const m of ms){
  if(kind==='plain'){
   for(const gear of Object.values(m.equip))if(gear){gear.affixes={};gear.affixOrigins={};gear.affixPositions={};}continue;
  }
  if(['resist','fixedOnly','enchantOnly','allResist'].includes(kind)){
   const key=kind==='allResist'?'ALL_STATUS_RES':'STATUS_RES:'+id;
   const candidates=['enchantOnly','allResist'].includes(kind)?[]:defs(star).filter(x=>x.slot==='accessory'&&(x.intrinsicEffects?.[key]??x.fixedEffects?.[key]??0)>0).sort((a,b)=>b.star-a.star);
   const slot='accessory1',before=m.equip[slot];
   m.equip[slot]=null;
   for(const def of candidates){
    // Same-star or lower, common quality, actual issued definition, no additional random effects.
    const gear=makeFixtureGear(d,g,m,def,0,0,profile(star,2),seedFor('fixed',star,id,m.id,def.id));
    if(gear&&canEquip(d,m,slot,gear).ok){m.equip[slot]=gear;fixedIds.push(def.id);changes++;break;}
   }
   if(!m.equip[slot])m.equip[slot]=before;
   if(kind!=='fixedOnly')for(const slot of ['head','body','arm','accessory2'])if(replaceAffix(m,m.equip[slot],key))changes++;
  }else if(kind==='inflict'){
   for(const slot of ['weapon','cloak','accessory1','accessory2'])if(replaceAffix(m,m.equip[slot], 'STATUS_RATE:'+id))changes++;
   if(['poison','toxic','burn','bleed'].includes(id))for(const slot of ['accessory1','accessory2'])if(replaceAffix(m,m.equip[slot], 'DOT_POWER:'+id))changes++;
  }
  assert(equipmentWeight(d,m)?.ok!==false,'overweight fixture');
 }
 heal(g);
 return {changes,fixedIds};
}
const normalSite=d.worldRoutes.nodes.find(x=>x.rank===3&&!x.pending&&d.dungeonFloors.some(f=>f.dungeonId===x.id&&f.worldEncounter?.formation));
const normal=formations(d,normalSite,1).normal[0];assert(normal);
const probeFoes=prepareBenchmarkEnemies(normal.foes,{...rules,dungeonId:normalSite.id,floor:normal.floor});
const freshBattle=(g,seed,foes=probeFoes)=>createBattle(d,g,{enemies:structuredClone(foes),seed,firstBattle:true,canFlee:false});
function draws(p,seed,N=4000){const state={rng:seed};let hits=0;for(let k=0;k<N;k++)hits+=Number(rand(state)<p);return hits/N;}
function chanceProbe(arm, id,star,kit,boss){
 configure(arm);
 const g=baseGame(star);const setup=specialized(g,star,id,kit);
 const b=freshBattle(g,seedFor('probe',id,star,kit,boss));
 const e=b.enemies[0];e.boss=boss;e.statusAffinity={};e.statusHits={};e.controlGuardUntil=0;
 const st=d.statusEffects.get(id);
 const base=.4,ally=allyStatusChance(d,g,b,0,id,statusBaseRateFor(d,id,base)),res=1-allyStatusChance(d,g,b,0,id,1);
 let enemy;d.statusDesignObserveChance=p=>enemy=p;
 statusProbeInflict(d,g,b,0,0,[id,base],1,false);delete d.statusDesignObserveChance;
 assert(Number.isFinite(enemy),id);
 const m=g.party[0];
 return {arm,id,star,kit,boss,base,ally,allySample:draws(ally,seedFor('ally',id,star,kit,boss)),enemy,enemySample:draws(enemy,seedFor('enemy',id,star,kit,boss)),res,
  statusRate:affixSum(m,'STATUS_RATE',d)/100+affixSum(m,'STATUS_RATE:'+id,d)/100,
  dotPower:affixSum(m,'DOT_POWER',d)/100+affixSum(m,'DOT_POWER:'+id,d)/100,setup};
}
function effectProbe(arm,id,side,seed){
 configure(arm);
 const g=baseGame(3);heal(g);const b=freshBattle(g,seed);
 const i=0,e=b.enemies[0],st=d.statusEffects.get(id),state={turns:st.turns,n:1,actor:0,potency:1};
 const target=side==='ally'?b.allies[0]:e;
 target.statuses[id]=state;
 const hp0=side==='ally'?g.party[0].hp:e.hp,mp0=side==='ally'?g.party[0].mp:e.mp;
 let skipped=0,forced=0,miss=0;
 // Isolate the per-opportunity behavior; do not model subsequent enemy skill selection for ally probes.
 for(let k=1;k<=3;k++){
  b.round=k;
  if(side==='ally'){
   if(g.party[i].hp<=0)break;
   const acts=statusProbeAllyStart(d,g,b,i);
   if(!acts)skipped++;
   else {
    if(statusProbeForced(d,b,target))forced++;
    statusProbeBleed(d,g,b,i);
    if(id==='blind'){const r=statusProbeAttackDamage(d,g,b,i,0,null,1,{});miss+=r.misses;}
   }
   statusProbeTick(d,b,target,g.party[i].name);
  }else{
   // The genuine enemy action path uses once-per-round DoT budgets.
   if(e.hp<=0)break;
   const before=b.log.slice();
   statusProbeEnemyTurn(d,g,b,0);
   const msg=b.log.slice(Math.max(0,before.length-(before.length===b.log.length?8:0)));
   skipped+=Number(msg.some(x=>x.includes(e.name+'は')&&x.includes('で動けない')));
   miss+=Number(msg.some(x=>x.includes(e.name+'の攻撃ははずれた')));
   // Keep actors alive so later observations are not censored by other damage.
   for(const m of g.party){m.hp=maxHp(d,m);m.mp=maxMp(d,m);}
  }
 }
 return {hpLoss:(hp0-(side==='ally'?g.party[0].hp:e.hp))/hp0,mpLoss:(mp0-(side==='ally'?g.party[0].mp:e.mp))/Math.max(1,mp0),skipped,forced,miss};
}
function urgentCure(g,b,opts){
 const score={doom:100,petrify:95,charm:90,toxic:85,curse:80,paralysis:70,confusion:65,freeze:60,sleep:55,blind:50,poison:45,burn:40,bleed:40,fear:40,silence:40,seal:40,weaken:25,bind:20,stun:15,taunt:10};
 const candidates=[];
 for(const [i,m] of g.party.entries())if(m.hp>0)for(const id of Object.keys(b.allies[i].statuses)){
  const st=d.statusEffects.get(id);if(!st)continue;
  for(const o of opts.skills.filter(x=>!x.reason&&['cure','cure_all'].includes(x.skill.kind)&&!x.allyTargetReasons?.[i])){
   if(o.skill.effect.master?!o.skill.effect.rules?.cure_statuses?.includes(id):!curedBy(st,o.skill.name))continue;
   if(id==='petrify'&&o.skill.effect.master)continue;
   candidates.push({score:score[id]+2,action:{type:'skill',skillId:o.skill.id,target:i}});
  }
  for(const o of opts.items.filter(x=>!x.reason&&x.item.effect==='cure_status'&&!x.allyTargetReasons?.[i]))if(curedBy(st,o.item.name))candidates.push({score:score[id],action:{type:'item',itemId:o.item.id,target:i}});
 }
 return candidates.sort((a,b)=>b.score-a.score)[0]?.action;
}
function battleRun(g,foes,seed,acc,{cure=true,initial=null}={}){
 const b=freshBattle(g,seed,foes),answers=rngFor(seed^0x5f3759df);
 const hpStart=g.party.reduce((s,m)=>s+maxHp(d,m),0),hp0=g.party.reduce((s,m)=>s+m.hp,0);
 if(initial){
  const {side,id}=initial,st=d.statusEffects.get(id),target=side==='ally'?b.allies[0]:b.enemies[0];
  target.statuses[id]={turns:st.turns,n:1,actor:side==='ally'?0:1,potency:1};
 }
 let questions=0,blocked=0,enemyActions=0,cureActions=0,hpLoss=0,ko=0,allyApplications=0,enemyApplications=0;
 const blacklist=new Set();
 function observe(fn){
  const hp=g.party.map(m=>m.hp),old=b.log.slice(),oldA=b.allies.map(x=>new Set(Object.keys(x.statuses))),oldE=b.enemies.map(x=>new Set(Object.keys(x.statuses)));
  const r=fn();
  for(const [i,m] of g.party.entries()){hpLoss+=Math.max(0,hp[i]-m.hp);ko+=Number(hp[i]>0&&m.hp<=0);allyApplications+=Object.keys(b.allies[i].statuses).filter(x=>!oldA[i].has(x)).length;}
  for(const [i,e] of b.enemies.entries())enemyApplications+=Object.keys(e.statuses).filter(x=>!oldE[i].has(x)).length;
  return r;
 }
 for(let ticks=0;!b.result&&ticks<1200&&questions<240;ticks++){
  if(!observe(()=>nextTurn(d,g,b,{onEnemyAction:()=>enemyActions++})))break;
  if(!observe(()=>prepareQuizAction(d,g,b)))continue;
  const i=b.turn.i,raw=actionOptions(d,g,b,i);
  const opts={...raw,skills:raw.skills.filter(x=>!blacklist.has(i+':'+x.skill.id)&&!x.itemChoices?.length&&!x.civicItems?.length&&!x.natureChoices?.length)};
  let a=(cure?urgentCure(g,b,opts):null)??chooseAction(d,g,b,opts,{supportAware:true});
  if(!cure&&(a.type==='skill'&&['cure','cure_all'].includes(d.skills.get(a.skillId)?.kind)||a.type==='item'&&d.items.get(a.itemId)?.effect==='cure_status'))a={type:'attack',target:b.enemies.findIndex(x=>x.hp>0&&!x.statuses.petrify)};
  if(a.type==='skill'){
   const o=opts.skills.find(x=>x.skill.id===a.skillId);
   if(o?.elements?.length&&!o.elements.includes(a.element))a={...a,element:o.elements[0]};
   if(!o||o.reason)a={type:'attack',target:b.enemies.findIndex(x=>x.hp>0&&!x.statuses.petrify)};
  }
  if(['skill','item','attack','landing'].includes(a.type)&&targetKind(d,a,g.party[i],b)==='enemy'&&!(b.enemies[a.target]?.hp>0))a={...a,target:b.enemies.findIndex(x=>x.hp>0&&!x.statuses.petrify)};
  if(b.enemies.some(e=>e.redesignCharge?.round===b.round&&e.redesignCharge.targets.includes(i))&&a.type==='attack')a={type:'redesignGuard'};
  const isCure=a.type==='skill'&&['cure','cure_all'].includes(d.skills.get(a.skillId)?.kind)||a.type==='item'&&d.items.get(a.itemId)?.effect==='cure_status';
  setPending(b,a,{wordId:'status-lab'});
  const r=observe(()=>resolvePending(d,g,b,answers()<acc));questions++;
  if(r?.blocked){blocked++;if(a.type==='skill')blacklist.add(i+':'+a.skillId);else throw Error('Blocked: '+r.blocked);}
  else if(isCure)cureActions++;
 }
 const hpEnd=g.party.reduce((s,m)=>s+m.hp,0);
 const outcome=b.result==='win'?'win':b.result==='lose'?'loss':'timeout';
 const result={outcome,questions,rounds:b.round,blocked,enemyActions,cureActions,hpLossPct:100*hpLoss/hpStart,hpEndPct:100*hpEnd/hpStart,ko,allyApplications,enemyApplications,carry:Object.keys(b.allies.flatMap(a=>Object.keys(a.statuses))).length};
 if(outcome==='win')finishBattle(d,g,b);
 return result;
}
const rows=[];
if(mode==='probe'){
 for(const id of ids)for(const star of [3,7])for(const kit of ['plain','standard','resist','inflict'])for(const boss of [false,true])for(const arm of arms)rows.push(chanceProbe(arm,id,star,kit,boss));
 // Effect probes use actual opportunities (not a combat win-rate). 32 RNG seeds, each arm paired.
 for(const id of ids)for(const side of ['ally','enemy'])for(const arm of ['fixed','candidate']){
  const samples=Array.from({length:32},(_,i)=>effectProbe(arm,id,side,seedFor('effect',id,side,i)));
  rows.push({effect:true,id,side,arm,n:samples.length,...Object.fromEntries(Object.keys(samples[0]).map(k=>[k,samples.reduce((s,r)=>s+r[k],0)/samples.length]))});
 }
}else if(mode==='battle'||mode==='battleB'){
 const scenarios=[];
 // Deterministic native normal + fixed encounter per active star, prioritizing a site with meaningful ailments.
 for(let star=1;star<=7;star++){
  const nodes=d.worldRoutes.nodes.filter(x=>x.rank===star&&!x.pending);
  const pools=nodes.map(node=>({node,pools:formations(d,node,2,17)}));
  for(const role of ['normal','boss']){
   const entries=pools.flatMap(({node,pools})=>(pools[role]??[]).map(f=>({node,f,foes:prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor})})));
   const score=x=>x.foes.reduce((sum,e)=>sum+(e.skillProfile?.skills??[]).reduce((n,s)=>n+(s.ailments?.length??Number(Boolean(s.status))),0),0);
   const selected=entries.sort((a,b)=>score(b)-score(a))[0];if(!selected)continue;
   scenarios.push({star,role,foes:selected.foes,site:selected.node.id});
  }
 }
 for(const t of JOB_ARENA_TIERS){
  const e=makeEnemy(d,t.enemyId,{lv:t.recommendedLevel,boss:true});applyEnemyConcepts({enemyConceptRevision:1},[e]);scenarios.push({star:t.rank,role:'arena',foes:[e],site:t.id});
 }
 for(const [idx,s] of scenarios.entries())if(idx%shards===shard){
  // Select most common authored ailment for a targeted build, no future RNG.
  const tally={};for(const e of s.foes)for(const a of (e.skillProfile?.skills??[]).flatMap(x=>x.ailments??(x.status?[{id:x.status,rate:x.statusRate}]:[])))tally[a.id]=(tally[a.id]??0)+a.rate;
  const id=Object.keys(tally).filter(x=>ids.includes(x)).sort((a,b)=>tally[b]-tally[a])[0]??'poison';
  for(const kit of (mode==='battleB'?['standard','resist','stun']:['standard','resist','inflict']))for(const accuracy of (mode==='battleB'?[.8]:[.8,.95]))for(let j=0;j<n;j++){
   configure('fixed');const g0=baseGame(s.star,s.role==='arena'?3:2);if(s.role==='arena')for(const prior of JOB_ARENA_TIERS.slice(0,s.star-1))grantFixtureArenaJobs(d,g0,prior.id);
   const setup=specialized(g0,s.star,kit==='inflict'?'poison':kit==='stun'?'stun':id,kit==='stun'?'inflict':kit,true);
   const seed=seedFor('native',s.site,s.role,j,accuracy);
   for(const arm of ['fixed',mode==='battleB'?'candidateB':'candidate']){
    configure(arm);const g=structuredClone(g0);
    rows.push({star:s.star,role:s.role,site:s.site,kit,accuracy,seed,arm,id,setup,...battleRun(g,s.foes,seed,accuracy)});
   }
  }
 }
}else if(mode==='bossstress'){
 const fixedOptions=d.worldRoutes.nodes.filter(x=>x.rank===3&&!x.pending).flatMap(node=>formations(d,node,1,13).boss.map(f=>({node,f,foes:prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor})})));
 const selected=fixedOptions.sort((a,b)=>b.foes.reduce((n,e)=>n+e.maxHp,0)-a.foes.reduce((n,e)=>n+e.maxHp,0))[0];
 assert(selected);
 for(const [idx,id] of ids.entries())if(idx%shards===shard)for(const cure of [true,false])for(let j=0;j<n;j++){
  const seed=seedFor('bossstress',id,j);
  for(const arm of ['fixed','candidateB']){
   configure(arm);const g=baseGame(3,2);
   rows.push({id,side:'ally',cure,seed,arm,site:selected.node.id,...battleRun(g,selected.foes,seed,.8,{cure,initial:{id,side:'ally'}})});
  }
 }
}else if(mode==='verify'){
 const audit=[];
 for(const star of [3,7])for(const id of ids)for(const kit of ['standard','fixedOnly','enchantOnly','allResist','resist'])rows.push(chanceProbe('candidateB',id,star,kit,false));
 for(const id of ['paralysis','fear','stun','poison','doom'])for(const boss of [false,true])for(const tier of ['×','△','〇','◎','★']){
  configure('candidateB');const g=baseGame(3);const e=freshBattle(g,17).enemies[0];e.boss=boss;e.statusAffinity={[id]:tier};e.statusHits={};e.controlGuardUntil=0;
  let p;d.statusDesignObserveChance=x=>p=x;const b=freshBattle(g,17,[e]);statusProbeInflict(d,g,b,0,0,[id,.4],1,false);delete d.statusDesignObserveChance;
  rows.push({affinity:true,id,boss,tier,p});
 }

 for(const arm of ['fixed','candidate','candidateB'])for(const boss of [false,true])rows.push(chanceProbe(arm,'stun',3,'inflict',boss));
 for(const id of ['poison','toxic','burn','bleed'])for(const arm of ['fixed','candidateB'])for(const kit of ['standard','inflict'])for(const boss of [false,true]){
  configure(arm);const g=baseGame(3);specialized(g,3,id,kit);const b=freshBattle(g,seedFor('potency',id,kit,boss)),e=b.enemies[0];
  e.boss=boss;e.statusAffinity={};e.statusHits={};e.controlGuardUntil=0;
  const initial=e.hp;
  for(let i=0;i<100&&!e.statuses[id];i++)statusProbeInflict(d,g,b,0,0,[id,1],1,false);
  assert(e.statuses[id],id);const potency=e.statuses[id].potency;
  for(let i=1;i<=3;i++){b.round=i;if(e.hp>0)statusProbeEnemyTurn(d,g,b,0);for(const m of g.party){m.hp=maxHp(d,m);m.mp=maxMp(d,m);}}
  rows.push({dot:true,id,arm,kit,boss,potency,loss:(initial-e.hp)/initial});
 }
 for(const arm of ['fixed','candidateB']){
  configure(arm);const g=baseGame(3),b=freshBattle(g,1234),e=b.enemies[0],a=b.allies[0],m=g.party[0];
  const state=id=>({turns:d.statusEffects.get(id).turns,n:1,actor:0,potency:1});
  for(const side of ['ally','enemy']){
   const unit=side==='ally'?a:e;
   unit.statuses={doom:state('doom')};
   audit.push({arm,side,id:'doom',results:[1,2,3].map(()=>statusProbeDoom(d,b,unit,'test'))});
   unit.statuses={petrify:state('petrify')};
   audit.push({arm,side,id:'petrify',canAct:side==='ally'?canAct(g,b,0):enemyCanAct(e)});
   unit.statuses={};
  }
  m.hp=Math.floor(maxHp(d,m)/2);a.statuses={curse:state('curse')};const hp=m.hp;
  statusProbeHeal(d,g,b,0,999);
  audit.push({arm,id:'curse',healBlocked:m.hp===hp});assert.equal(m.hp,hp);
  a.statuses={};const stats=battleStats(d,g,b,0);a.statuses={bind:state('bind')};
  audit.push({arm,id:'bind',allySpdRatio:battleStats(d,g,b,0).spd/stats.spd});
  a.statuses={burn:state('burn')};
  audit.push({arm,id:'burn',allyStrRatio:battleStats(d,g,b,0).str/stats.str});
  a.statuses={};e.statuses={bind:state('bind')};
  audit.push({arm,id:'bind',enemySpdDown:statusProbeEnemyDebuff(d,e,'spd')});
  e.statuses={};
  for(const id of ['paralysis','confusion','stun','sleep','freeze','charm']){
   a.statuses={[id]:state(id)};let skipped=0,forced=0;const N=4096;
   for(let k=0;k<N;k++){skipped+=Number(Boolean(statusProbeBlocked(d,b,a)));forced+=Number(Boolean(statusProbeForced(d,b,a)));}
   audit.push({arm,id,skipped:skipped/N,forced:forced/N});
  }
  a.statuses={};
  for(const id of ['fear','silence','seal']){
   a.statuses={[id]:state(id)};
   const block=actionOptions(d,g,b,0).skills.filter(x=>x.reason?.includes(d.statusEffects.get(id).name)).length;
   audit.push({arm,id,restrictedWarriorSkills:block});
  }
  e.statuses={};e.statusAffinity={};e.boss=false;
  for(const id of ['poison','toxic'])for(let k=0;k<20&&!e.statuses[id];k++)statusProbeInflict(d,g,b,0,0,[id,1],1,false);
  if(arm==='candidateB')assert(!e.statuses.poison&&e.statuses.toxic);
  audit.push({arm,id:'toxic',coexists:Boolean(e.statuses.poison&&e.statuses.toxic)});
  // An actual enemy attack can inflict toxic on an ally; force only the test skill and target availability.
  const tg=baseGame(3),tb=freshBattle(tg,441);
  for(let j=1;j<tg.party.length;j++)tg.party[j].hp=0;
  const te=tb.enemies[0];te.skillProfile=null;te.tactics=null;te.status='toxic';te.statusRate=1;te.magicRate=0;te.str=1;te.mag=1;te.sureHit=true;te.actionCount=1;te.boss=false;
  tb.allies[0].statuses={poison:state('poison')};
  for(let k=1;k<=12&&!tb.allies[0].statuses.toxic;k++){tb.round=k;tg.party[0].hp=maxHp(d,tg.party[0]);statusProbeEnemyTurn(d,tg,tb,0);}
  assert(tb.allies[0].statuses.toxic,'toxic was not delivered to ally');
  const coexists=Boolean(tb.allies[0].statuses.poison);
  tb.allies[0].statuses.toxic.n=2;
  for(let k=13;k<=24;k++){tb.round=k;tg.party[0].hp=maxHp(d,tg.party[0]);statusProbeEnemyTurn(d,tg,tb,0);}
  const stage=tb.allies[0].statuses.toxic?.n;
  if(arm==='candidateB'){assert(!coexists);assert.equal(stage,2);}
  audit.push({arm,side:'ally',id:'toxic',actualEnemyAttack:true,coexists,stageAfterReapply:stage});
  // Actual selected single target is redirected only in B.
  const gg=baseGame(3),bb=freshBattle(gg,712,[structuredClone(probeFoes[0]),structuredClone(probeFoes[0])]);
  for(const x of bb.enemies){x.hp=x.maxHp=100000;x.evasion=0;}
  bb.allies[0].statuses={taunt:{turns:2,n:1,actor:1}};
  bb.round=1;bb.turn={side:'ally',i:0};setPending(bb,{type:'attack',target:0},{wordId:'taunt-probe'});resolvePending(d,gg,bb,true);
  const damageTargets=bb.enemies.map(x=>x.maxHp-x.hp);
  if(arm==='candidateB')assert(damageTargets[1]>0&&damageTargets[0]===0);
  audit.push({arm,id:'taunt',side:'ally',damageTargets});

  for(const id of ids){
   const st=d.statusEffects.get(id),items=[...d.items.values()].filter(it=>it.effect==='cure_status'&&curedBy(st,it.name)).map(it=>({id:it.id,rank:it.shopRank??null}));
   audit.push({arm,id,cureItems:items});
  }
 }
 for(const arm of ['fixed','candidateB'])for(const kit of ['standard','onHit','poisonOnly','onHitDamage']){
  configure(arm);const g0=baseGame(3),m=g0.party[0];
  const changed=kit==='onHit'?Number(replaceAffix(m,m.equip.weapon,'STATUS_ON_HIT:poison')):kit==='onHitDamage'?Number(replaceAffix(m,m.equip.accessory1,'VS_STATUS:poison')):0;
  let applied=0,landed=0,totalDamage=0;const N=192;
  for(let k=0;k<N;k++){
   const g=structuredClone(g0),b=freshBattle(g,seedFor('onhit',k)),e=b.enemies[0];
   e.hp=e.maxHp=100000;e.statusAffinity={};e.evasion=0;e.boss=false;b.round=1;
   if(['poisonOnly','onHitDamage'].includes(kit))e.statuses.poison={turns:3,n:1,potency:1,actor:0};
   b.turn={side:'ally',i:0};setPending(b,{type:'attack',target:0},{wordId:'probe'});
   resolvePending(d,g,b,true);
   if(e.hp<e.maxHp)landed++;
   if(e.statuses.poison)applied++;
   totalDamage+=e.maxHp-e.hp;
  }
  rows.push({onHit:true,arm,kit,changed,N,landed,applied,meanDamage:totalDamage/N});
 }
 rows.push(...audit.map(x=>({...x,audit:true})));
}else if(mode==='stress'){
 for(const [idx,id] of ids.entries())if(idx%shards===shard)for(const side of ['ally','enemy'])for(const cure of [true,false])for(let j=0;j<n;j++){
  const seed=seedFor('stress',id,side,j);
  for(const arm of ['fixed','candidate']){
   configure(arm);const g=baseGame(3);
   rows.push({id,side,cure,seed,arm,...battleRun(g,probeFoes,seed,.8,{cure,initial:{id,side}})});
  }
 }
}else throw Error('unknown mode');
writeFileSync(out,JSON.stringify({mode,shard,shards,n,jobs:spec.jobs,rows},null,2));
console.log(mode,shard,rows.length);

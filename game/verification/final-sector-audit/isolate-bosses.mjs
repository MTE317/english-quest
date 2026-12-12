// Verification only: replay naturally earned boss entries without changing opponents or rewards.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {seededRng} from '../../tests/helpers.js';
import {actionOptions,allyElementMultiplier,battleStats,collectBattleHits,nextTurn,prepareQuizAction,resolvePending,setPending} from '../../js/battle.js';
import {canEquip,equipFromStorage,gearDef,maxHp,maxMp} from '../../js/character.js';
import {equipBlock,equipSkill,jobSkills,learnAndEquipSkill,learnBlock} from '../../js/growth.js';
import {chooseAction} from '../../../sim/balance.mjs';

const data=await loadLiveData();
const file=process.argv[2];
assert(file,'Pass capture JSON from campaign-play.mjs');
const repeat=Number(process.env.REPLAYS??12), attempt=Number(process.env.ATTEMPT??0);
assert(Number.isSafeInteger(repeat)&&repeat>=1);
const policies=['control','armor','resistance','boss-first','satellites-first','guard','early-heal','cleanse','blessing','cover'];
const arms=process.env.ARMS?['control',...process.env.ARMS.split(',').filter(id=>id!=='control')]:policies;
assert(arms.every(id=>policies.includes(id)),'Unknown policy');
const snapshots=Object.entries(JSON.parse(readFileSync(file,'utf8')).results)
 .flatMap(([name,{runs}])=>runs.flatMap((run,i)=>run.bossStates.map(snap=>({name,seedIndex:i+1,...snap}))))
 .filter(s=>!attempt||s.battleNumber===attempt);
assert(snapshots.length,'No naturally reached snapshots');
const slots=['head','body','arm','offhand','cloak','accessory1','accessory2'];
const traceHits=process.env.TRACE_HITS==='1';
const incr=(obj,key)=>obj[key]=(obj[key]??0)+1;

function defenseScore(game,b,i,orthez,arm){
 const s=battleStats(data,game,b,i);
 if(arm==='armor')return orthez?s.def:s.res;
 const weights=orthez?{blunt:.7,slash:.3}:{dark:.7,none:.3};
 return -Object.entries(weights).reduce((z,[e,w])=>z+w*allyElementMultiplier(data,game,b,i,e,!orthez),0);
}
function prepare(snapshot,arm){
 const game=structuredClone(snapshot.game),b=structuredClone(snapshot.battle);
 const boss=b.enemies.find(e=>e.boss&&!e.bounty);
 const changes=[];
 if(['armor','resistance'].includes(arm)) for(const [i,m] of game.party.entries())for(const slot of slots){
  const before=m.equip[slot],orthez=boss.monsterId==='map5_null_orthez';
  let best=null,score=defenseScore(game,b,i,orthez,arm);
  if(slot==='offhand'&&before&&gearDef(data,before).slot==='weapon')continue;
  for(const gear of game.storage.gear){
   if(slot==='offhand'&&gearDef(data,gear).slot!=='shield'||!canEquip(data,m,slot,gear).ok)continue;
   m.equip[slot]=gear;
   const value=maxHp(data,m)>=m.hp&&maxMp(data,m)>=m.mp?defenseScore(game,b,i,orthez,arm):-Infinity;
   m.equip[slot]=before;
   if(value>score+1e-7){best=gear;score=value;}
  }
  if(best){
   equipFromStorage(data,game,m,slot,best.uid);
   changes.push({member:m.job,slot,from:before?.id,fromUid:before?.uid,to:best.id,toUid:best.uid});
  }
 }
 if(['blessing','cover'].includes(arm)){
  const job=arm==='blessing'?'white_mage':'knight',name=arm==='blessing'?'守りの祝福':'護衛';
  const m=game.party.find(m=>m.job===job),s=m&&jobSkills(data,m.job,m).find(s=>s.name===name);
  if(!s)changes.push({unavailable:name});
  else{
   const ap=m.ap;
   if(!m.learned.includes(s.id)&&!learnBlock(data,m,s))learnAndEquipSkill(data,m,s.id);
   if(m.learned.includes(s.id)&&!m.loadout.actions.includes(s.id)&&!equipBlock(data,m,s))equipSkill(data,m,s.id);
   changes.push({skill:s.id,ap:ap-m.ap,equipped:m.loadout.actions.includes(s.id)});
  }
 }
 assert.deepEqual(game.party.map(m=>[m.hp,m.mp]),snapshot.game.party.map(m=>[m.hp,m.mp]),`arrival HP/MP must not change: ${arm}`);
 assert.deepEqual(game.items,snapshot.game.items,'must not grant supplies');
 assert.equal(game.gold,snapshot.game.gold,'must not grant money');
 return {game,b,changes};
}
function exposed(game,b,boss){
 const status=boss.monsterId==='map5_null_orthez'?'bleed':boss.monsterId==='map5_null_azravel'?'curse':'seal';
 const allies=game.party.map((m,i)=>({i,hp:m.hp,max:maxHp(data,m)})).filter(x=>x.hp>0&&!b.allies[x.i].statuses.petrify);
 const tagged=allies.filter(x=>b.allies[x.i].statuses[status]).sort((a,z)=>a.hp/a.max-z.hp/z.max);
 return {status,allies,tagged};
}
function choose(game,b,options,arm,boss,tally){
 const normal=chooseAction(data,game,b,options);
 if(['control','armor','resistance'].includes(arm))return normal;
 const kind=data.skills.get(normal.skillId)?.kind;
 if(data.items.get(normal.itemId)?.effect==='revive_pct'||kind==='revive')return normal;
 const {status,allies,tagged}=exposed(game,b,boss),actor=b.turn.i;
 const skills=options.skills.filter(x=>!x.reason);
 const legal=(row,i)=>!row?.allyTargetReasons?.[i];
 const skillAct=(row,i)=>({type:'skill',skillId:row.skill.id,target:i});
 if(arm==='cleanse')for(const {i} of tagged){
  const cure=skills.find(row=>row.skill.kind==='cure'&&row.skill.effect.rules?.cure_statuses?.includes(status)&&legal(row,i));
  const itemId={bleed:'blood_salve',seal:'throat_drop'}[status];
  const item=options.items.find(x=>!x.reason&&x.item.id===itemId);
  if(!cure&&!item)continue;
  tally.cleanseWindows++;
  return cure?skillAct(cure,i):{type:'item',itemId,target:i};
 }
 if(arm==='guard'&&(b.allies[actor].redesignGuard?.through??0)<b.round&&boss.hp>0){
  const me=allies.find(t=>t.i===actor);
  const incoming=b.queue.some(t=>t.side==='enemy'&&b.enemies[t.i]===boss);
  if(me&&incoming&&!['heal','heal_all','cure'].includes(kind)&&(me.hp/me.max<.6||tagged.some(t=>t.i===actor)))return {type:'redesignGuard'};
 }
 if(arm==='early-heal'){
  const wounded=allies.filter(t=>!b.allies[t.i].statuses.curse&&t.hp/t.max<.82).sort((a,z)=>a.hp/a.max-z.hp/z.max);
  const t=wounded[0],s=t&&skills.find(x=>x.skill.kind===(wounded.length>=2?'heal_all':'heal')&&legal(x,t.i));
  if(s)return skillAct(s,t.i);
 }
 if(['blessing','cover'].includes(arm)){
  const s=skills.find(x=>x.skill.name===(arm==='blessing'?'守りの祝福':'護衛'));
  const t=allies.sort((a,z)=>Number(tagged.some(x=>x.i===z.i))-Number(tagged.some(x=>x.i===a.i))||a.hp/a.max-z.hp/z.max)
   .find(x=>x.i!==actor&&x.hp/x.max<.8&&legal(s,x.i)&&!b.allies[x.i].buffs.cut&&
    !b.allies[x.i].masterEffects?.[s?.skill.id]&&(arm!=='cover'||(!b.allies[actor].masterCover&&game.party[actor].hp>maxHp(data,game.party[actor])*.5)));
  if(s&&t)return skillAct(s,t.i);
 }
 if(['boss-first','satellites-first'].includes(arm)){
  const row=skills.find(s=>s.skill.id===normal.skillId);
  if(normal.type==='attack'||row?.skill.kind==='attack'&&!['all','random'].includes(row.skill.effect.tgt)){
   const targets=b.enemies.map((e,i)=>({e,i})).filter(x=>x.e.hp>0&&!row?.targetReasons?.[x.i]);
   const t=arm==='boss-first'?targets.find(x=>x.e===boss):targets.filter(x=>x.e!==boss).sort((a,z)=>a.e.hp-z.e.hp)[0];
   if(t)return {...normal,target:t.i};
  }
 }
 return normal;
}
function replay(prepared,battleNumber,arm,index){
 const game=structuredClone(prepared.game),b=structuredClone(prepared.b);
 const boss=b.enemies.find(e=>e.boss&&!e.bounty),answer=seededRng((battleNumber*1009+index)^0xfa1242);
 b.rng=(b.rng^Math.imul(index+1,0x9e3779b9))>>>0;
 const t={direct:0,bleed:0,questions:0,answerCorrect:0,mpPaid:0,actions:{},bossActions:{},cleanseWindows:0,clearedStatus:0,coverProcs:0};
 const trace=traceHits&&index===0?[]:null;
 const account=(hits,phase)=>{
  for(const h of hits){
   if(h.damage<=0)continue;
   if(trace)trace.push({round:b.round,phase,from:h.source?.side==='enemy'?b.enemies[h.source.i]?.monsterId:h.source?.side??null,target:h.target,damage:h.damage,element:h.source?.element??null});
   if(h.target.side!=='ally')continue;
   if(h.source?.side==='enemy')t.direct+=h.damage;
   else if(phase==='bleed')t.bleed+=h.damage;
  }
 };
 for(let ticks=0;!b.result&&t.questions<300&&ticks<1500;ticks++){
  let advanced,ready;
  const covers=b.allies.map(a=>a.lastCoverClock);
  account(collectBattleHits(b,()=>{advanced=nextTurn(data,game,b,{onEnemyAction:(i,n)=>{if(b.enemies[i]===boss)incr(t.bossActions,n);}});}), 'enemy');
  t.coverProcs+=b.allies.filter((a,i)=>a.lastCoverClock!==covers[i]).length;
  if(!advanced)break;
  account(collectBattleHits(b,()=>{ready=prepareQuizAction(data,game,b);}), 'bleed');
  if(!ready)continue;
  const actor=b.turn.i,beforeMp=game.party[actor].mp;
  const action=choose(game,b,actionOptions(data,game,b,actor),arm,boss,t);
  const {status,tagged}=exposed(game,b,boss);
  setPending(b,action,{wordId:'audit-answer'});
  const correct=answer()<.8;
  let result;
  account(collectBattleHits(b,()=>{result=resolvePending(data,game,b,correct);}), 'player');
  assert(!result?.blocked,`illegal ${arm} action ${JSON.stringify(action)}: ${result?.blocked}`);
  if(arm==='cleanse'&&tagged.some(x=>x.i===action.target)&&!b.allies[action.target]?.statuses[status]&&
   (data.items.get(action.itemId)?.effect==='cure_status'||data.skills.get(action.skillId)?.kind==='cure'))t.clearedStatus++;
  incr(t.actions,data.skills.get(action.skillId)?.name??action.itemId??action.type);
  t.mpPaid+=Math.max(0,beforeMp-game.party[actor].mp);
  t.questions++;t.answerCorrect+=Number(correct);
 }
 return {result:b.result,rounds:b.round,bossHpPct:100*boss.hp/boss.maxHp,...t,trace};
}
const reports=snapshots.map(s=>{
 const {game,battle,battleNumber,floor,seedIndex}=s, baseline=[];
 const vitals={HP:game.party.reduce((n,m)=>n+m.hp,0),MP:game.party.reduce((n,m)=>n+m.mp,0),
  ap:game.party.map(m=>m.ap),jobs:game.party.map(m=>m.job),levels:game.party.map(m=>m.lv),
  mp:game.party.map(m=>m.mp),items:game.items,earnedStoredGear:game.storage.gear.length,
  enemies:battle.enemies.map(e=>({id:e.monsterId,hp:e.hp,level:e.lv})),
  gear:game.party.map(m=>Object.fromEntries(Object.entries(m.equip).filter(([,g])=>g).map(([slot,g])=>[slot,[g.id,g.uid,g.enh]])))};
 const summary=Object.fromEntries(arms.map(arm=>{
  const prepared=prepare(s,arm),noAlternate=battle.enemies.length===1&&['boss-first','satellites-first'].includes(arm);
  const runs=noAlternate?baseline:Array.from({length:repeat},(_,i)=>replay(prepared,battleNumber,arm,i));
  if(arm==='control')baseline.push(...runs);
  const total=fn=>runs.reduce((n,r)=>n+fn(r),0),mean=key=>Math.round(100*total(r=>r[key])/repeat)/100;
  const counts=group=>Object.fromEntries([...new Set(runs.flatMap(r=>Object.keys(r[group])))].sort().map(key=>[key,total(r=>r[group][key]??0)]));
  return [arm,{wins:total(r=>Number(r.result==='win')),unfinished:total(r=>Number(r.result==null)),
   rounds:mean('rounds'),questions:mean('questions'),bossHpPct:mean('bossHpPct'),direct:mean('direct'),bleed:mean('bleed'),
   actions:counts('actions'),bossActions:counts('bossActions'),cleanseWindows:total(r=>r.cleanseWindows),
   clearedStatus:total(r=>r.clearedStatus),coverProcs:total(r=>r.coverProcs),mpPaid:mean('mpPaid'),
   changes:prepared.changes,...(traceHits&&{firstReplayHits:runs[0].trace})}];
 }));
 console.error(`Measured earned entry ${battleNumber}, ${arms.length} policies, ${repeat} seeds`);
 return {battleNumber,floor,seedIndex,vitals,summary};
});
console.log(JSON.stringify({repeat,method:'paired seeds, nominal 80% independent answers, actual engine',reports},null,2));

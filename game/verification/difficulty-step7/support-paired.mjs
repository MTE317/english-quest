// STEP7 focused same-turn comparison; never change runtime source data.
// node game/verification/difficulty-step7/support-paired.mjs PATH-TO-637-SNAPSHOTS OUT-CSV
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
const root=pathToFileURL(resolve(process.env.EQ7_REPO??'.')+'/');
const load=rel=>import(new URL(rel,root));
const {loadLiveData}=await load('game/verification/difficulty-design/live-data.mjs');
const {readSnapshots}=await load('game/verification/difficulty-step5/replay.mjs');
const {seedFor}=await load('game/verification/difficulty-step5/replay-combat.mjs');
const {prepareBenchmarkEnemies,formations}=await load('game/verification/star-winrate/measure.mjs');
const {chooseAction,rngFor}=await load('sim/balance.mjs');
const {worldDataForRun}=await load('game/js/world-journey.js');
const {pinEnemyStatPreview}=await load('game/js/encounter-stat-preview.js');
const {activeWorldEnemyCombatRules}=await load('game/js/dungeon.js');
const workshop=await load('game/js/workshop.js');
const {canBrew,brew}=workshop.canBrew?workshop:await load('game/verification/legacy-adventure-v3/workshop.js');
const {exchangeEssences,exchangeMixedEssences}=await load('game/verification/legacy-town/essence-exchange.js');
const {maxHp,maxMp}=await load('game/js/character.js');
const {actionOptions,createBattle,nextTurn,prepareQuizAction,setPending,resolvePending,targetKind,battleStats,enemyCanAct}=await load('game/js/battle.js');
const focus=['map3_ocean_palace','map5_sealed_corridor','map5_abandoned_foundry','map5_central_elevator','map5_ancient_city_heart','map5_sector_zero'];
const publicData=await loadLiveData(), flags={worldLayout:publicData.worldRoutes.layout,worldEncounterRevision:publicData.worldRoutes.encounterRevision};
pinEnemyStatPreview(publicData,flags);
const data=worldDataForRun(publicData,flags);
const snapshots=readSnapshots(process.argv[2]);
const rows=[];
const sites=process.env.EQ7_SUPPORT_SITES?.split(',')??focus;
const extraProfiles=process.env.EQ7_SUPPORT_EXPERT==='1'?['expert']:[];
const questionCap=Number(process.env.EQ7_SUPPORT_QCAP??180);
const maxParties=Number(process.env.EQ7_SUPPORT_PARTIES??6), combatSeeds=Number(process.env.EQ7_SUPPORT_SEEDS??4);
function prep(snapshot,id){
  const g=structuredClone(snapshot.game);
  g.gold=snapshot.goldSpendable??g.gold;
  if(g.items[id]>0)return {g,provenance:'existing',gold:0};
  const r=data.alchemyRecipes.find(x=>x.result===id);
  if(canBrew(data,g,r)){brew(data,g,r);return {g,provenance:'paid',gold:r.gold};}
  const [[mana,amount],[ess]]=r.materials.split('|').map(p=>p.split(':'));
  const s=data.essenceDefs.get(ess),stock=g.storage.materials;
  if(g.gold<r.gold||(stock[mana]??0)<Number(amount))return {provenance:'short-mana-or-gold'};
  const prior=[...data.essenceDefs.values()].find(x=>x.essenceGradeVersion===2&&s.essenceFamily===x.essenceFamily&&s.essenceStage-1===x.essenceStage&&stock[x.id]>=3);
  let provenance;
  if(prior){exchangeEssences(data,g,{sourceId:prior.id,targetId:ess,count:1});provenance='paid+upgrade';}
  else {
    let remain=3;const sources=[];
    for(const x of data.essenceDefs.values()){
      if(!remain)break;
      if(x.essenceGradeVersion===2&&s.essenceStage===x.essenceStage&&x.id!==ess&&stock[x.id]>0){
        const count=Math.min(stock[x.id],remain);sources.push({id:x.id,count});remain-=count;
      }
    }
    if(remain)return {provenance:'short-essence'};
    exchangeMixedEssences(data,g,{sources,targetId:ess});provenance='paid+exchange';
  }
  assert(canBrew(data,g,r));brew(data,g,r);return {g,provenance,gold:r.gold};
}
const sum=xs=>xs.reduce((a,b)=>a+b,0);
function run(base,node,formation,seed,id,arm){
 const g=structuredClone(base);
 for(const m of g.party){m.hp=maxHp(data,m);m.mp=maxMp(data,m);m.persist=[];m.persistState={};}
 const enemies=prepareBenchmarkEnemies(formation.foes,{...activeWorldEnemyCombatRules(data),dungeonId:node.id,floor:formation.floor});
 const b=createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false});
 const answers=rngFor(seed^0x5f3759df),ignore=new Set();
 let mark=null,questions=0,turns=0,hpLoss=0,mpSpend=0,uses=0,skills=0;
 while(!b.result&&questions<questionCap&&turns++<1200){
   const hp=g.party.map(m=>m.hp),mp=g.party.map(m=>m.mp);
   if(!nextTurn(data,g,b))break;
   if(!prepareQuizAction(data,g,b))continue;
   const i=b.turn.i, m=g.party[i], key=x=>i+':'+x.skill.id;
   const opts=actionOptions(data,g,b,i);
   opts.skills=opts.skills.filter(x=>!ignore.has(key(x))&&!x.itemChoices?.length&&!x.civicItems?.length&&!x.natureChoices?.length);
   let action=chooseAction(data,g,b,opts,{supportAware:true});
   const atk=action.type==='attack'||action.type==='skill'&&['attack','fixed_damage','delayed'].includes(data.skills.get(action.skillId)?.kind);
   const target=b.enemies.findIndex(e=>e.boss&&enemyCanAct(e)), own=b.enemies.findIndex(enemyCanAct);
   if(!mark&&atk&&target>=0&&b.round<=2&&opts.items.some(x=>x.item.id===id&&!x.reason)){
     const offensive=opts.skills.find(x=>!x.reason&&['attack','fixed_damage','delayed'].includes(x.skill.kind)&&!x.targetReasons?.[target]);
     const skill=action.type==='skill'?action:offensive?{type:'skill',skillId:offensive.skill.id,target,element:offensive.elements?.[0]}:null;
     mark={slot:i,round:b.round,question:questions+1,skillAvailable:!!skill,option:skill?.skillId??null,applied:false,
       hpAtDecision:sum(g.party.map(m=>m.hp)),enemyHpAtDecision:b.enemies[target].hp,firstDamage:null,firstHpLoss:null,effectValue:null};
     const counterpart=opts.skills.find(({skill,reason,targetReasons})=>!reason&&!targetReasons?.[target]&&
       (id.startsWith('buff_str')?skill.kind==='party_buff'&&skill.effect.buff?.str>0:
       skill.kind==='debuff'&&(skill.effect.rules?.attack_after?.debuff?.mag>0||skill.effect.rules?.garden?.debuff?.values?.mag>0)));
     mark.supportAvailable=!!counterpart;mark.supportOption=counterpart?.skill.id??null;
     if(arm==='s'&&!skill||arm==='k'&&!counterpart)return null;
     action=arm==='i'?{type:'item',itemId:id,target}:arm==='a'?{type:'attack',target}:arm==='k'?{type:'skill',skillId:counterpart.skill.id,target}:{...skill,target};
   }
   if(!action) action={type:'attack',target:own};
   const selected=opts.skills.find(x=>x.skill.id===action.skillId);
   if(selected?.elements?.length&&!selected.elements.includes(action.element))action={...action,element:selected.elements[0]};
   const kind=targetKind(data,action,m,b);
   if(kind==='enemy'&&(!enemyCanAct(b.enemies[action.target]??{hp:0})||selected?.targetReasons?.[action.target])){
     const t=b.enemies.findIndex((x,j)=>enemyCanAct(x)&&!selected?.targetReasons?.[j]);
     action=t>=0?{...action,target:t}:{type:'attack',target:own};
   }
   const itemCount=g.items[id]??0,bossHp=target<0?0:b.enemies[target].hp,str=battleStats(data,g,b,i).str;
   setPending(b,action,{wordId:'step7-paired-verification'});const answer=answers()<.8;
   const result=resolvePending(data,g,b,answer);questions++;
   if(result?.blocked&&action.type==='skill'){ignore.add(i+':'+action.skillId);}
   if(!result?.blocked&&action.type==='skill')skills++;
   uses+=Math.max(0,itemCount-(g.items[id]??0));
   if(mark?.question===questions){
     mark.answer=answer;
     mark.applied=!!(arm==='i'&&(data.items.get(id).effect==='alchemy_buff'?b.allies[i].alchemyEffects?.str:b.enemies[target].alchemyEffects?.mag));
     mark.effectValue=arm==='i'?(data.items.get(id).effect==='alchemy_buff'?(b.allies[i].alchemyEffects?.str?.value??0):(b.enemies[target].alchemyEffects?.mag?.value??0)):null;
     mark.firstDamage=bossHp-(target<0?0:b.enemies[target].hp);
     mark.firstStatDelta=battleStats(data,g,b,i).str-str;
   }
   hpLoss+=sum(g.party.map((m,k)=>Math.max(0,hp[k]-m.hp)));
   mpSpend+=sum(g.party.map((m,k)=>Math.max(0,mp[k]-m.mp)));
 }
 if(!mark)return null;
 return {...mark,outcome:b.result??'censored',rounds:b.round,questions,hpLoss,mpSpend,uses,skills,
   remainingBossHp:sum(b.enemies.filter(x=>x.boss).map(x=>x.hp)),endHp:sum(g.party.map(m=>m.hp)),endMp:sum(g.party.map(m=>m.mp))};
}
for(const site of sites){
 const node=data.worldRoutes.nodes.find(n=>n.id===site);assert(node);
 const pool=formations(data,node,4,2471);
 const candidates=pool.boss.length?pool.boss:pool.midboss;
 const cohort=snapshots.filter(s=>s.star===node.rank&&['S2','S3'].includes(s.stage)&&
  ['standard',...(node.rank===7?['beginner']:[]),...extraProfiles].includes(s.profile)&&s.composition==='balanced'&&!s.diary);
 for(const family of ['buff_str','debuff_mag']){
  const id=family+'_'+node.rank;
  for(const profile of [...new Set(cohort.map(p=>p.profile))])for(const stage of ['S2','S3']){
   const eligible=cohort.filter(s=>s.profile===profile&&s.stage===stage);
   const unique=[...new Map(eligible.map(s=>[s.partySeed,s])).values()].slice(0,maxParties);
   for(const snap of unique){
    const payment=prep(snap,id),m={site,star:node.rank,profile,stage,partySeed:snap.partySeed,id,provenance:payment.provenance,gold:payment.gold??null};
    if(!payment.g){rows.push({...m,seed:null,arm:'unobserved',outcome:'not-affordable'});continue;}
    for(let j=0;j<combatSeeds;j++){
     const seed=seedFor('step7-paired-support',site,snap.partySeed,j);
     const f=candidates[j%candidates.length];assert(f);
     const samples=['a','s','i',...(process.env.EQ7_SUPPORT_SKILLS==='1'?['k']:[])].map(arm=>[arm,run(payment.g,node,f,seed,id,arm)]);
     const matched=samples.filter(([,r])=>r);
     const key=r=>[r.slot,r.round,r.question,r.answer,r.hpAtDecision,r.enemyHpAtDecision].join(':');
     if(matched.length<2){rows.push({...m,seed,arm:'unobserved',outcome:'no-eligible-action'});continue;}
     assert.equal(new Set(matched.map(([,r])=>key(r))).size,1,'intervention not paired');
     for(const [arm,r] of matched)rows.push({...m,seed,arm,...r});
    }
   }
  }
 }
}
const keys=[...new Set(rows.flatMap(Object.keys))];
const q=x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"';
writeFileSync(process.argv[3],keys.join(',')+'\n'+rows.map(r=>keys.map(k=>q(r[k])).join(',')).join('\n')+'\n');
console.log(rows.length,'raw rows');

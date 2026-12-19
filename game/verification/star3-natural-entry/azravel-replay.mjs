// Replay Azravel from synthetic natural campaign snapshots. Nothing is added to the release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { actionOptions, collectBattleHits, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { useItemOutsideBattle, useIncense, incenseBuffs } from '../../js/dungeon.js';
import { availableJobs, changeJob, commonBlock, equipBlock, equipSkill, learnBlock, learnCommon, learnSkill, learnedSkillLevel, unequipSkill, upgradeSkill, upgradeSkillBlock } from '../../js/growth.js';
import { equipRecommended, maxHp, maxMp } from '../../js/character.js';
import { goldJobUnlockFee, unlockJob } from '../../js/temple.js';
import { seededRng } from '../../tests/helpers.js';
import { chooseAction } from '../../../sim/balance.mjs';

const data=await loadLiveData({legacySkillFixtures:true});
const files=process.argv.slice(2).filter(arg=>!arg.startsWith('--'));
const count=Number(process.argv.find(arg=>arg.startsWith('--samples='))?.slice(10)??16);
assert(files.length>0&&Number.isInteger(count)&&count>0,'give inputs and a positive --samples');
const counterplay={fire:true,items:true,common:true,ward:true,supportAware:true};
const variants={live:{},affinityPrep:{...counterplay,affinity:true},affinityTiming:{...counterplay,affinity:true,target:2,sweepFrom:3},routine80:{...counterplay,routine:.8},routine70:{...counterplay,routine:.7},counterplayScope:{...counterplay,target:2},
 sweepLater:{...counterplay,sweepFrom:3},scopeSweepLater:{...counterplay,target:2,sweepFrom:3},
 scopeSweepLaterMag90:{...counterplay,target:2,sweepFrom:3,mag:.9},support:{supportAware:true},firePrepSupport:{fire:true,items:true,common:true,ward:true,supportAware:true},items:{items:true},common:{common:true},ward:{ward:true},
 prep:{items:true,common:true,ward:true},fire:{fire:true},firePrep:{fire:true,items:true,common:true,ward:true},
 bardPrep:{bard:true,fire:true,items:true,common:true,ward:true,supportAware:true},
 bardPrepBasicTwo:{bard:true,fire:true,items:true,common:true,ward:true,supportAware:true,target:2},
 firePrepBasicTwo:{fire:true,items:true,common:true,ward:true,target:2},basicTwo:{target:2},
 prepBasicTwo:{items:true,common:true,ward:true,target:2},prepBasicTwoMag90:{items:true,common:true,ward:true,target:2,mag:.9}};
const only=process.argv.find(x=>x.startsWith('--variants='))?.slice(11).split(',')??Object.keys(variants);
assert(only.every(id=>id in variants));
const outcome=[];
function play(state,variant,seed){
 const g=structuredClone(state.game), fight=structuredClone(state.battle);
 const boss=fight.enemies.find(e=>e.monsterId==='map5_null_azravel');
 assert(boss);
 const consumptions={};
 const recordIncoming=process.argv.includes('--trace-incoming');
 const goldBefore=g.gold;
 let bardEnabled=false,bardAp=0;
 if(variant.bard){
  const m=g.party[3], job='bard', hpMissing=maxHp(data,m)-m.hp, mpMissing=maxMp(data,m)-m.mp;
  if(!availableJobs(data,g).some(j=>j.id===job)&&Number.isInteger(goldJobUnlockFee(data,job)))
   unlockJob(data,g,job);
  if(m.job!==job&&availableJobs(data,g).some(j=>j.id===job))changeJob(data,g,3,job);
  if(m.job===job){
   equipRecommended(data,g,m);
   const before=m.ap;
   for(const id of ['bard_A05','bard_A01','bard_A03','bard_A04']){
    const skill=data.skills.get(id);
    if(!learnBlock(data,m,skill))learnSkill(data,m,id);
    if(m.learned.includes(id))while(learnedSkillLevel(m,skill)<3&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
    if(m.learned.includes(id)&&!equipBlock(data,m,skill))equipSkill(data,m,id);
   }
   bardAp=before-m.ap;
   bardEnabled=m.loadout.actions.includes('bard_A05');
   if(m.hp>0){m.hp=Math.max(1,maxHp(data,m)-hpMissing);m.mp=Math.max(0,maxMp(data,m)-mpMissing);}
  }
 }
 const wardId=variant.ward&&['resist_dark_2','resist_dark_1'].find(id=>g.items[id]);
 if(wardId){
  const run={}, session={run,game:g,updateRun: callback=>callback(run,g)};
  useIncense(data,session,wardId);
  // Use the selected ward in place of any already active elemental ward.
  fight.incenseBuffs=Object.fromEntries(Object.entries(fight.incenseBuffs??{}).filter(([key])=>!key.startsWith('eres:')));
  Object.assign(fight.incenseBuffs,incenseBuffs(run));
  consumptions[wardId]=1;
 }
 let commonLearned=0, apSpent=bardAp;
 if(variant.common)for(const m of g.party){
  const hp=maxHp(data,m),mp=maxMp(data,m),before=m.ap;
  for(const node of data.commonTree)if(!commonBlock(data,m,node)){
   learnCommon(data,m,node.id);
   commonLearned++;
  }
  // Buying these as a town build, then starting this fight with the same absolute
  // HP/MP damage carried from the preceding floors, not an extra free heal.
  if(m.hp>0){m.hp+=maxHp(data,m)-hp;m.mp+=maxMp(data,m)-mp;}
  apSpent+=before-m.ap;
 }
 const use=(id,i)=>{useItemOutsideBattle(data,g,id,i);consumptions[id]=(consumptions[id]??0)+1;};
 let fireEnabled=false;
 if(variant.fire)for(const m of g.party.filter(x=>x.job==='black_mage')){
  const before=m.ap;
  for(const id of ['black_mage_A01','black_mage_A07']){
   const skill=data.skills.get(id);
   if(!learnBlock(data,m,skill))learnSkill(data,m,id);
   if(m.learned.includes(id))while(learnedSkillLevel(m,skill)<5&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
   if(id==='black_mage_A07'&&m.loadout.actions.includes('black_mage_A09'))unequipSkill(data,g,m,'black_mage_A09');
   if(m.learned.includes(id)&&!equipBlock(data,m,skill))equipSkill(data,m,id);
  }
  apSpent+=before-m.ap;
  fireEnabled ||= m.loadout.actions.includes('black_mage_A07');
 }
 let affinityEnabled=0;
 if(variant.affinity)for(const m of g.party){
  const ids={warrior:['warrior_A05','warrior_A04'],black_mage:['black_mage_A04','black_mage_A08']}[m.job];
  if(!ids)continue;
  const [id,replace]=ids, skill=data.skills.get(id), before=m.ap;
  if(!learnBlock(data,m,skill))learnSkill(data,m,id);
  while(m.learned.includes(id)&&learnedSkillLevel(m,skill)<5&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
  if(m.learned.includes(id)&&!m.loadout.actions.includes(id)){
   if(m.loadout.actions.includes(replace))unequipSkill(data,g,m,replace);
   if(!equipBlock(data,m,skill))equipSkill(data,m,id);
  }
  apSpent+=before-m.ap;
  if(m.loadout.actions.includes(id))affinityEnabled++;
 }
 if(variant.items)for(const [i,m] of g.party.entries()){
  if(m.hp<=0&&g.items.revive_salts)use('revive_salts',i);
  for(const id of ['hi_potion','potion'])while(m.hp>0&&m.hp<maxHp(data,m)*.9&&g.items[id])use(id,i);
  for(const id of ['hi_ether','ether'])while(m.hp>0&&m.mp<maxMp(data,m)*.75&&g.items[id])use(id,i);
 }
 if(variant.mag)boss.mag=Math.round(boss.mag*variant.mag);
 if(variant.target||variant.sweepFrom||variant.routine)boss.skillProfile.skills=boss.skillProfile.skills.map(s=>{
  if(variant.routine&&(s.id==='map5_null_azravel_basic'||s.id==='map5_null_azravel_sweep'))
   return {...s,power:s.power*variant.routine};
  if(variant.target&&s.basic&&s.kind==='attack')return {...s,targets:variant.target};
  if(variant.sweepFrom&&s.id==='map5_null_azravel_sweep')return {...s,when:{...s.when,fromRound:variant.sweepFrom}};
  return s;
 });
 fight.rng=seed>>>0;
 const answers=seededRng(seed^0x1e64c297);
 let asked=0,ticks=0,fireOrders=0,mpGives=0,mpGiven=0,affinityOrders=0,affinityApplied=0;
 const incoming={};
 while(!fight.result&&asked<300&&ticks++<1500){
  let turn;
  if(recordIncoming){
   const announced=[], hp=g.party.map(m=>m.hp);
   const hits=collectBattleHits(fight,()=>{
    turn=nextTurn(data,g,fight,{onEnemyAction:(i,name)=>{if(fight.enemies[i]===boss)announced.push({name,round:fight.round});}});
   }).filter(hit=>hit.target.side==='ally'&&hit.source?.side==='enemy');
   if(announced.length===1&&hits.length){
    const stat=incoming[announced[0].name]??={hits:0,damage:0,windows:0,ko:0,roundOne:0};
    stat.hits+=hits.length;
    stat.damage+=hits.reduce((n,x)=>n+x.damage,0);
    stat.ko+=g.party.filter((m,i)=>m.hp<=0&&hp[i]>0).length;
    stat.windows++;
    if(announced[0].round===1)stat.roundOne++;
   }
  }else turn=nextTurn(data,g,fight);
  if(!turn)break;
  if(!prepareQuizAction(data,g,fight))continue;
  const options=actionOptions(data,g,fight,fight.turn.i);
  let action=chooseAction(data,g,fight,options,{supportAware:variant.supportAware===true});
  const stance=variant.affinity&&{warrior:['warrior_A05','bleed'],black_mage:['black_mage_A04','burn']}[g.party[fight.turn.i].job];
  const hadAffinity=stance&&Boolean(boss.statuses[stance[1]]);
  const picked=data.skills.get(action.skillId);
  if(stance&&action.type!=='item'&&(!picked||picked.kind==='attack')&&!boss.statuses[stance[1]]&&boss.hp>0
      &&options.skills.some(x=>x.skill.id===stance[0]&&!x.reason)){
   action={type:'skill',skillId:stance[0],target:fight.enemies.indexOf(boss)};
   affinityOrders++;
  }
  if(action.skillId==='black_mage_A07')fireOrders++;
  const mpBefore=action.skillId==='bard_A05'?g.party[action.target].mp:null;
  setPending(fight,action,{wordId:'synthetic-answer'});
  resolvePending(data,g,fight,answers()<.8);
  if(stance&&!hadAffinity&&action.skillId===stance[0]&&boss.statuses[stance[1]])affinityApplied++;
  if(mpBefore!==null){mpGives++;mpGiven+=Math.max(0,g.party[action.target].mp-mpBefore);}
  asked++;
 }
 return {outcome:fight.result??'censored',rounds:fight.round,questions:asked,bossHp:boss.hp,consumptions,commonLearned,apSpent,fireEnabled,fireOrders,bardEnabled,mpGives,mpGiven,goldSpent:goldBefore-g.gold,affinityEnabled,affinityOrders,affinityApplied,incoming};
}
const seen=new Set();
for(const file of files){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 const runs=Object.values(batch.results).flatMap(c=>c.runs);
 runs.forEach((run,i)=>{
  const seed=batch.seedStart+i;
  assert(!seen.has(seed),'duplicate seed '+seed);
  seen.add(seed);
  const state=run.bossStates?.find(x=>x.site==='map5_sector_zero'&&x.floor===10);
  if(!state){outcome.push({seed,notReached:true});return;}
  for(const name of only){
   const variant=variants[name];
   const results=Array.from({length:count},(_,i)=>play(state,variant,Math.imul(i+1,0x9e3779b1)^seed));
   const mean=k=>+(results.reduce((s,r)=>s+r[k],0)/count).toFixed(2);
   const counts={};
   for(const {incoming} of results)for(const [name,stats] of Object.entries(incoming)){
    const row=counts[name]??={};
    for(const [k,v] of Object.entries(stats))row[k]=(row[k]??0)+v;
   }
   outcome.push({seed,battleNumber:state.battleNumber,level:state.game.party[0].lv,name,samples:count,
    wins:results.filter(r=>r.outcome==='win').length, losses:results.filter(r=>r.outcome==='lose').length,
    consumptions:results[0].consumptions, commonLearned:results[0].commonLearned, apSpent:results[0].apSpent, fireEnabled:results[0].fireEnabled, meanFireOrders:mean('fireOrders'), bardEnabled:results[0].bardEnabled,meanMpGives:mean('mpGives'),meanMpGiven:mean('mpGiven'),goldSpent:results[0].goldSpent, affinityEnabled:results[0].affinityEnabled,meanAffinityOrders:mean('affinityOrders'),meanAffinityApplied:mean('affinityApplied'), incoming:counts, meanRounds:mean('rounds'), meanQuestions:mean('questions'),meanBossHpLeft:mean('bossHp')});
  }
 });
}
assert(seen.size,'no campaign inputs');
console.log(JSON.stringify(outcome,null,2));

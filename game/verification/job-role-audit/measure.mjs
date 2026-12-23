import { supplyJobMaterials } from '../job-material-fixture.mjs';
// Public-rule discrete audit. The earlier all50-loadout supplies only its pairing and action-target helpers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { rngFor,chooseAction } from '../../../sim/balance.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { availableJobs,changeJob,jobWeightPlan,jobSkills,learnBlock,learnSkill,equipBlock,equipSkill,upgradeSkillBlock,upgradeSkill } from '../../js/growth.js';
import { canEquip,equipFromStorage,gearDef,maxHp,maxMp } from '../../js/character.js';
import { makeEncounter,floorRow } from '../../js/encounter.js';
import { actionOptions,canAct,collectBattleHits,createBattle,elementMul,enemyCanAct,nextTurn,prepareQuizAction,resolvePending,setPending,targetKind } from '../../js/battle.js';
import { weaponAllowed,activeMark,activeField,activeDuel,ownCurseMark,ownedBlessing,cloneCount } from '../../js/job-combat.js';
import { applyEnemyTacticsForRun,currentEnemyTacticsRevision } from '../../js/enemy-tactics-rollout.js';
import { dropRefreshPool,rollOrdinaryBattleGear } from '../../js/drop-refresh.js';
import { goldJobCandidates,goldJobUnlockFee,unlockJob } from '../../js/temple.js';
const flags=new Map(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
const profile=flags.get('profile')??'released';
assert(['before','released'].includes(profile));
const published=profile==='released';
const data=await loadLiveData({publishEquipment:published});
assert.equal(data.skillRefresh?.version,15);
assert.equal([...data.skills.values()].filter(s=>s.skillRefreshVersion).length,850);
assert.equal(data.worldRoutes.encounterRevision,'world-enemy-v4');
assert.equal(currentEnemyTacticsRevision,7);
assert.equal(data.balance.equipment_weight?.enabled,published);
assert.equal(Boolean(data.introEquipmentTrial?.enabled),published);
if(published)assert(data.introEquipmentTrial?.maxStar===12&&data.introEquipmentTrial.decor);
const jobs=data.jobs;
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
assert(fresh().skillRefreshVersion===15);
assert(jobSkills(data,'warrior',fresh().party[0]).some(s=>s.id==='V2-warrior-A01'));
const groups=[
 ['warrior','monk','dark_knight','berserker','samurai','ascetic','executioner','pirate','hero','demon_lord','sword_saint','overlord'],
 ['knight','paladin','gladiator','dragoon','puppeteer','machinist'],
 ['hunter','thief','ninja','assassin','bounty_hunter','gunner','beastmaster','jester','gambler','archaeologist'],
 ['black_mage','spellblade','elementalist','witch','hexer','necromancer','onmyoji','summoner','druid','astrologer','alchemist','sage'],
 ['white_mage','warrior_monk','shrine_maiden','apothecary','saint'],
 ['bard','dancer','strategist','merchant','cook'],
];
const slotByJob=Object.fromEntries(groups.flatMap((js,i)=>js.map(j=>[j,i])));
assert.equal(jobs.length,50);
assert.deepEqual([...jobs.map(j=>j.id)].sort(),Object.keys(slotByJob).sort());
const roster=['warrior','knight','hunter','black_mage','white_mage','bard'];
const contexts=[{id:'group',node:'map5_ancient_city_heart',floor:1,level:28,star:5,ap:280},{id:'boss',node:'map5_ancient_city_heart',floor:3,level:28,star:5,ap:280}];
const roleProbe=new Set(['heal','heal_all','cure','cure_all','revive']);
const offense=new Set(['attack','fixed_damage','delayed','jump']);
const tacticalKinds=new Set(['status','debuff','party_buff','ally_buff','self_buff','mp_give']);
const count=Number(flags.get('seeds')??2), seedBase=198416;
assert(Number.isSafeInteger(count)&&count>=1);
const add=(t,k)=>t[k]=(t[k]??0)+1;
const pool=(star)=>dropRefreshPool(data,star).flatMap(row=>row.defs).sort((a,z)=>a.itemLv-z.itemLv||a.id.localeCompare(z.id));
const familiarJob=new Set(['puppeteer','machinist']);
const poolAt=pool(5),minted=new Map();
function controlledDrop(game,definition){
 if(!minted.has(definition.id)){
  const seed=rngFor(4321), source={nextUid:1};
  for(let n=0;n<256&&!minted.has(definition.id);n++){
   for(const g of rollOrdinaryBattleGear(data,source,definition.star,seed,
     row=>row.defs.some(d=>d.id===definition.id)?1:0,{lineupGeneration:data.dropRefreshRoleIdentityVersion,introEquipmentTrial:published,cloakAccessoryTrial:published})){
    if(g.id===definition.id&&g.rarity==='common'&&!Object.keys(g.affixes??{}).length)minted.set(definition.id,g);
   }
  }
  assert(minted.has(definition.id),'no controlled common drop: '+definition.id);
 }
 return {...structuredClone(minted.get(definition.id)),uid:game.nextUid++};
}
function ratios(game,b){
 return game.party.flatMap((m,i)=>m.hp>0&&!b.allies[i].statuses.petrify?[{i,hp:m.hp/maxHp(data,m),mp:m.mp/maxMp(data,m)}]:[])
  .sort((x,y)=>x.hp-y.hp);
}
const candidate=(opts,id)=>opts.find(x=>x.skill.id===id);
const tacticalByJob={
 knight:(a,b,g,i,w)=>w?.hp<.72&&!a.cover?'A01':null,
 paladin:(a,b,g,i,w)=>w?.hp<.76&&!ownedBlessing(b,i,w.i)?'A02':null,
 samurai:(a)=>!a.stance?'A01':null,
 gladiator:(a,b,g,i,w,e)=>e?.boss&&!activeDuel(g,b,i)?'A01':null,
 ninja:(a,b,g,i,w,e)=>e?.boss&&!cloneCount(a)?'A01':null,
 bounty_hunter:(a,b,g,i,w,e)=>e?.boss&&!activeMark(g,b,i)?'A01':null,
 dragoon:(a,b,g,i,w,e)=>e?.boss&&b.round%2===1?'A02':null,
 gunner:(a,b,g,i,w,e,os)=>e?.boss&&(a.loaded??0)<1&&os.some(x=>x.skill.effect.rules?.ammo)?'A02':null,
 spellblade:(a,b,g,i,w,e)=>e?.boss&&!a.weaponEnchant&&elementMul(data,e,'fire')>1?'A01':null,
 elementalist:(a,b,g,i,w,e)=>e?.boss&&!activeField(g,b)&&elementMul(data,e,'wind')>=1?'A01':null,
 witch:(a,b,g,i,w,e)=>e?.boss&&!a.familiar?'A02':null,
 hexer:(a,b,g,i,w,e,os,t)=>e?.boss&&!ownCurseMark(b,i,t)?'A01':null,
};
function legalize(a,entry,game,b){
 if(entry){
  if(entry.elements?.length&&!a.element)a.element=[...entry.elements].sort((x,y)=>elementMul(data,b.enemies[a.target]??b.enemies[0],y)-elementMul(data,b.enemies[a.target]??b.enemies[0],x))[0];
  if(entry.natureChoices?.length)a.resourceIndex=entry.natureChoices[0].index;
  if(entry.itemChoices?.length||entry.civicItems?.length)a.itemId=(entry.itemChoices?.[0]??entry.civicItems?.[0]).id;
  if(entry.optionalClone)a.consumeClone=true;
  if(entry.optionalBlessing)a.consumeBlessing=true;
  if(entry.optionalCourage)a.spendCourage=true;
  if(entry.optionalHaki)a.spendHaki=true;
 }
 const i=b.turn.i,m=game.party[i],s=entry?.skill,r=s?.effect.rules??{};
 const live=b.enemies.flatMap((e,k)=>enemyCanAct(e)&&!entry?.targetReasons?.[k]?[k]:[]);
 if(!live.length)return null;
 const alive=ratios(game,b);
 if(r.civic_transfer||r.proxy_attack){
  a.sourceTarget=alive.filter(o=>o.i!==i).sort((a,z)=>z.mp-a.mp)[0]?.i;
  if(a.sourceTarget==null)return null;
 }
 if(r.move_blessing){
  a.sourceTarget=alive.find(o=>ownedBlessing(b,i,o.i))?.i;
  if(a.sourceTarget==null)return null;
 }
 const tk=targetKind(data,a,m);
 if(s?.effect.select_targets){
  a.targets=[...new Set([a.target,...live])].filter(x=>live.includes(x)).slice(0,s.effect.target_limit??live.length);
 }
 if(tk==='enemy'&&!live.includes(a.target))a.target=live[0];
 if(tk==='self')a.target=i;
 if(tk==='ally'){
  const candidates=alive.map(o=>o.i).filter(j=>!entry?.allyTargetReasons?.[j]&&j!==a.sourceTarget
    && !((r.cover?.target==='selected'||s?.kind==='mp_give')&&j===i));
  if(!candidates.length)return null;
  if(!candidates.includes(a.target))a.target=candidates[0];
 }
 if(tk==='ko_ally'){
  const fallen=game.party.findIndex((m,j)=>m.hp<=0&&!b.allies[j].statuses.petrify);
  if(fallen<0&&!(s?.kind==='heal_all'&&r.revive))return null;
  a.target=fallen>=0?fallen:null;
 }
 if(r.kill_followup)a.secondaryTarget=live.find(j=>j!==a.target)??null;
 return a;
}
function outfit(game,m,cfg){
 const d=data.jobsById.get(m.job);
 m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
 const shieldProbe=flags.has('shield-probe')&&slotByJob[m.job]===1;
 for(const slot of ['weapon',...(shieldProbe?['offhand']:[]),'head','body','arm']){
  const all=poolAt.filter(w=>w.slot===(slot==='offhand'?'shield':slot)).sort((a,z)=>Number(!preferred(a))-Number(!preferred(z)));
  function preferred(w){return w.slot==='weapon'?w.kind===d.startWeapon:w.armorWeight===d.startArmorWeight;}
  for(const definition of all){
   const g=controlledDrop(game,definition);
   if(canEquip(data,m,slot,g).ok){m.equip[slot]=g;break;}
  }
 }
}
function skillsFor(m,slot){
 const all=jobSkills(data,m.job,m).filter(s=>weaponAllowed(data,m,s));
 const n=s=>Number(s.id.slice(-2));
 const target=(s)=>{
  if(s.isFinal)return 9;
  if(flags.has('signature')&&familiarJob.has(m.job)&&['01','02'].includes(s.id.slice(-2))&&s.kind!=='passive')return -1+n(s)/100;
  if(s.kind==='passive')return 3+n(s)/100;
  if(slot===4&&roleProbe.has(s.kind))return n(s)/100;
  if([1,5].includes(slot)&&tacticalKinds.has(s.kind))return n(s)/100;
  if(offense.has(s.kind))return 1+n(s)/100;
  return 2+n(s)/100;
 };
 const order=[...all].sort((a,z)=>target(a)-target(z)||a.id.localeCompare(z.id));
 for(const s of order)if(!learnBlock(data,m,s))learnSkill(data,m,s.id);
 for(const s of order)if(!equipBlock(data,m,s))equipSkill(data,m,s.id);
 for(const s of order.filter(s=>m.loadout.actions.includes(s.id)||m.loadout.passives.includes(s.id))){
  if(!upgradeSkillBlock(data,m,s))upgradeSkill(data,m,s.id);
 }
}
function fixture(id,cfg){
 const slot=slotByJob[id],g=fresh();
 g.unlockedJobs=jobs.map(j=>j.id);g.gold=50000;
 for(const [i,m] of g.party.entries()){
  const j=i===slot?id:roster[i];
  m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
  supplyJobMaterials(data,g,i,j);
  if(m.job!==j)changeJob(data,g,i,j);
  m.lv=cfg.level;m.ap=cfg.ap;
  outfit(g,m,cfg);skillsFor(m,i);m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 }
 g.items={potion:3,ether:2,revive_salts:1};
 return {game:g,slot};
}
function action(game,b,opts,slot){
 if(opts.landing)return opts.landing;
 const i=b.turn.i,m=game.party[i],os=opts.skills.filter(o=>!o.reason);
 const alive=ratios(game,b),weakest=alive[0],enemies=b.enemies.map((e,j)=>({e,j})).filter(x=>enemyCanAct(x.e));
 const legal=os.filter(o=>Boolean(legalize({type:'skill',skillId:o.skill.id,target:0},o,game,b)));
 const picked=chooseAction(data,game,b,opts,{supportAware:true});
 const kind=data.skills.get(picked.skillId)?.kind;
 const boss=enemies.find(x=>x.e.boss),threat=boss??enemies.sort((a,z)=>z.e.hp-a.e.hp)[0];
 let chosen=picked;
 if(picked.type!=='item'&&!roleProbe.has(kind)&&threat){
  const a=b.allies[i],fixed=tacticalByJob[m.job]?.(a,b,game,i,weakest,threat.e,legal,threat.j);
  const row=fixed&&legal.find(o=>o.skill.id.endsWith('-'+fixed)||o.skill.id.endsWith('_'+fixed));
  const companion=m.job==='puppeteer'?a.puppet:a.machine;
  const signature=flags.has('signature')&&i===slot&&familiarJob.has(m.job)&&boss&&
   legal.find(o=>o.skill.id.endsWith(companion?.hp>0?'-A02':'-A01'));
  if(signature)chosen={type:'skill',skillId:signature.skill.id,target:signature.skill.kind==='attack'?threat.j:i};
  else if(row&&(slot===i||b.round<=2))chosen={type:'skill',skillId:row.skill.id,target:['self_buff','ally_buff','party_buff'].includes(row.skill.kind)?weakest?.i:threat.j};
  else if(i===slot&&[1,5].includes(slot)&&weakest?.hp<.65){
   const cover=legal.find(o=>o.skill.effect.rules?.cover?.target==='selected'&&!a.masterCover&&a.masterCoverRound!==b.round);
   const support=legal.find(o=>o.skill.kind==='ally_buff'&&Object.hasOwn(o.skill.effect.buff??{},'cut')&&!b.allies[weakest.i].masterEffects?.[o.skill.id]);
   const s=cover??support;
   if(s)chosen={type:'skill',skillId:s.skill.id,target:weakest.i};
  }
  if(chosen===picked&&opts.ultimate&&!opts.ultimate.reason&&boss&&offense.has(opts.ultimate.skill.kind))
   chosen={type:'skill',skillId:opts.ultimate.skill.id,target:threat.j};
 }
 const entry=[...os,...(opts.ultimate&&!opts.ultimate.reason?[opts.ultimate]:[])].find(o=>o.skill.id===chosen.skillId);
 if(chosen.type==='skill'&&!entry)return {type:'attack',target:threat?.j??0};
 return legalize(chosen,entry,game,b)??{type:'attack',target:threat?.j??0};
}
const controlIds=new Set(['sleep','freeze','stun','paralysis','confusion','charm','petrify','silence','bind','fear','seal']);
function simulate(template,cfg,trial,actualBattle){
 const game=structuredClone(template.game),slot=template.slot,seed=seedBase+trial*7919;
 const row=floorRow(data,cfg.node,cfg.floor);
 const enemies=actualBattle?null:makeEncounter(data,cfg.node,cfg.floor,rngFor(seed+3),{boss:Boolean(row.worldFixedEncounter),season:trial%2?'autumn':'spring',elites:false});
 if(enemies){
  applyEnemyTacticsForRun({dungeonId:cfg.node,enemyTacticsRevision:currentEnemyTacticsRevision},enemies);
  assert(enemies.every(e=>e.skillProfile?.version===2&&e.skillProfile.skills.length),cfg.node);
  if(cfg.id==='boss')assert(enemies.some(e=>e.monsterId==='map5_core_vertig'&&e.skillProfile.skills.some(s=>s.id==='map5_core_vertig_basic')),'expected current boss actions');
 }
 const b=actualBattle?createBattle(data,game,{enemies:structuredClone(actualBattle.enemies),seed:(actualBattle.rng^seed)>>>0,
  canFlee:actualBattle.canFlee,firstBattle:actualBattle.firstBattle,healingRulesGeneration:actualBattle.healingRulesGeneration,
  onHitStackingGeneration:actualBattle.onHitStackingGeneration,horizonMpBudget:structuredClone(actualBattle.horizonMpBudget??null)})
  :createBattle(data,game,{enemies,seed:seed+951,canFlee:false,firstBattle:true});
 if(actualBattle){b.incense=structuredClone(actualBattle.incense??[]);b.incenseBuffs=structuredClone(actualBattle.incenseBuffs??{});}
 const answer=rngFor(seed^0x9e3779b9), t={q:0,slotTurns:0,roleDamage:0,roleHealing:0,damageTaken:0,roleMp:0,roleControls:0,roleCover:0,enemyActions:0,uses:{},legal:{},rejected:0};
 const collect=(fn,measured=false)=>{
  for(const hit of collectBattleHits(b,fn,{recoveries:true})){
   if(hit.target.side==='ally'&&hit.source?.side==='enemy')t.damageTaken+=hit.damage??0;
   if(hit.target.side==='enemy'&&hit.source?.side==='ally'&&hit.source.i===slot)t.roleDamage+=hit.damage??0;
   if(measured&&hit.target.side==='ally'&&hit.resource==='HP')t.roleHealing+=hit.recovery??0;
  }
 };
 for(let n=0;n<400&&!b.result&&t.q<180;n++){
  let turn,ready;
  const after=b.allies[slot].lastCoverClock;
  collect(()=>{turn=nextTurn(data,game,b,{onEnemyAction(){t.enemyActions++;}});});
  t.roleCover+=Number(b.allies[slot].lastCoverClock!==after);
  if(!turn)break;
  collect(()=>{ready=prepareQuizAction(data,game,b);});
  if(!ready)continue;
  const i=b.turn.i,measured=i===slot,m=game.party[i],opts=actionOptions(data,game,b,i);
  if(measured){
   t.slotTurns++;
   for(const x of [...opts.skills,...(opts.ultimate?[opts.ultimate]:[])].filter(x=>!x.reason)){
    const act=legalize({type:'skill',skillId:x.skill.id,target:0},x,game,b);
    if(act)add(t.legal,x.skill.id);
   }
  }
  const before=b.enemies.map(e=>new Set(Object.keys(e.statuses))),beforeMp=m.mp,a=action(game,b,opts,slot);
  let r;
  const correct=answer()<.8;
  collect(()=>{setPending(b,a,{wordId:'role-audit'});r=resolvePending(data,game,b,correct);},measured);
  if(r?.blocked){
   t.rejected++;
   // Retry same input with a basic command; do not burn another review opportunity.
   const target=b.enemies.findIndex(enemyCanAct);
   collect(()=>{setPending(b,{type:'attack',target},{wordId:'role-audit'});resolvePending(data,game,b,correct);},measured);
  }
  if(measured){
   add(t.uses,r?.blocked?'attack':a.skillId??a.type);
   t.roleMp+=Math.max(0,beforeMp-m.mp);
   t.roleControls+=b.enemies.reduce((n,e,k)=>n+Object.keys(e.statuses).filter(s=>controlIds.has(s)&&!before[k].has(s)).length,0);
  }
  t.q++;
 }
 return {...t,rounds:b.round,result:b.result,alive:game.party.filter((m,i)=>canAct(game,b,i)).length,enemyLeft:b.enemies.reduce((n,e)=>n+e.hp,0),foes:b.enemies.map(e=>e.monsterId)};
}
const average=(xs)=>Math.round(100*xs.reduce((a,z)=>a+z,0)/xs.length)/100;
function summarize(rs){
 const sum=(k)=>Object.fromEntries([...new Set(rs.flatMap(r=>Object.keys(r[k])))].map(id=>[id,rs.reduce((n,r)=>n+(r[k][id]??0),0)]));
 return {win:rs.filter(x=>x.result==='win').length,unfinished:rs.filter(x=>!x.result).length,
  ...Object.fromEntries(['q','rounds','roleDamage','roleHealing','damageTaken','roleMp','roleControls','roleCover','enemyActions','enemyLeft','alive','slotTurns','rejected'].map(k=>[k,average(rs.map(r=>r[k]))])),
  legal:sum('legal'),uses:sum('uses')};
}
const pair=(a,z)=>({bothWins:a.filter((r,i)=>r.result==='win'&&z[i].result==='win').length,
 gainedWins:a.filter((r,i)=>r.result==='win'&&z[i].result!=='win').length,lostWins:a.filter((r,i)=>r.result!=='win'&&z[i].result==='win').length,
 delta:average(a.map((r,i)=>r.q-z[i].q))});
const report={profile,cases:contexts,seedBase,seeds:count,accuracy:.8,skillVersion:data.skillRefresh.version,skillCount:849,weight:published,enemyTacticsRevision:currentEnemyTacticsRevision,fixture:[],natural:[]};
const filter=flags.get('jobs')?.split(',');
const trials=Array.from({length:count},(_,i)=>i);
if(!flags.has('natural-only'))for(const cfg of contexts.filter(x=>!flags.has('context')||x.id===flags.get('context'))){
 const bases=new Map(roster.map(id=>[id,trials.map(i=>simulate(fixture(id,cfg),cfg,i))]));
 for(const j of jobs.filter(j=>!filter||filter.includes(j.id))){
  const ref=roster[slotByJob[j.id]],f=fixture(j.id,cfg);
  const runs=ref===j.id?bases.get(ref):trials.map(i=>simulate(f,cfg,i));
  report.fixture.push({case:cfg.id,job:j.id,name:j.name,ref,...summarize(runs),comparison:summarize(bases.get(ref)),paired:pair(runs,bases.get(ref)),
   loadout:f.game.party[f.slot].loadout,gear:Object.fromEntries(Object.entries(f.game.party[f.slot].equip).filter(([,g])=>g).map(([s,g])=>[s,g.id]))});
  if(report.fixture.length%10===0)console.error('fixture rows completed',report.fixture.length);
 }
}
function realParty(s,id,slot){
 const g=structuredClone(s.game),m=g.party[slot],ap=m.ap,gg=g.gold,phaseRole=slotByJob[id];
 const legalOffer=goldJobCandidates(data).some(j=>j.id===id);
 try{
  if(!availableJobs(data,g).some(j=>j.id===id)){
   if(!legalOffer)return {reason:'not offered'};
   unlockJob(data,g,id);
  }
  if(m.job!==id){
   const plan=jobWeightPlan(data,m,id);
   changeJob(data,g,slot,id,{removeUids:plan?.removed.map(x=>x.uid)??[]});
  }
 }catch(e){return {reason:e.message};}
 const def=data.jobsById.get(id);
 const weapons=[m.equip.weapon,...g.storage.gear].filter(item=>item&&gearDef(data,item).slot==='weapon'&&
   gearDef(data,item).kind===def.startWeapon&&canEquip(data,m,'weapon',item).ok);
 if(!weapons.length)return {reason:'no owned legal '+def.startWeapon};
 const sort=(a,z)=>gearDef(data,z).star-gearDef(data,a).star||z.enh-a.enh||a.uid-z.uid;
 const selected=weapons.sort(sort)[0];
 if(m.equip.weapon?.uid!==selected.uid)equipFromStorage(data,g,m,'weapon',selected.uid);
 for(const loc of ['head','body','arm'])if(!m.equip[loc]){
  const best=g.storage.gear.filter(item=>gearDef(data,item).slot===loc&&canEquip(data,m,loc,item).ok).sort(sort)[0];
  if(best)equipFromStorage(data,g,m,loc,best.uid);
 }
 m.loadout={actions:[],passives:[],ultimate:null};
 skillsFor(m,phaseRole);
 return {game:g,slot,spent:{ap:ap-m.ap,gold:gg-g.gold},
  gear:Object.fromEntries(Object.entries(m.equip).filter(([,g])=>g).map(([s,g])=>[s,[g.id,g.uid,g.enh]])),
  loadout:m.loadout};
}
if(flags.has('capture')){
 const route=JSON.parse(readFileSync(flags.get('capture'),'utf8'));
 const candidates=(flags.get('natural-jobs')??'').split(',').filter(Boolean);
 report.naturalChecks=[];
 for(const {runs} of Object.values(route.results))for(const [seed,r] of runs.entries())for(const s of r.bossStates){
  const accessible=new Set(availableJobs(data,s.game).map(j=>j.id));
  const offers=goldJobCandidates(data,s.game).map(j=>j.id??j.jobId??j.job?.id);
  report.natural.push({seed:seed+1,site:s.site,battle:s.battleNumber,level:s.game.party.map(m=>m.lv),ap:s.game.party.map(m=>m.ap),
   G:s.game.gold,access:[...accessible],affordableOffers:offers.filter(id=>id&&s.game.gold>=goldJobUnlockFee(data,id)),availableGear:s.game.storage.gear.length});
  for(const id of candidates){
   const ref=roster[slotByJob[id]],slot=[0,1,4,5,2,3][slotByJob[id]];
   const target=realParty(s,id,slot),control=realParty(s,ref,slot);
   const out={job:id,ref,slot,progressionSeed:seed+1,site:s.site,battle:s.battleNumber,foes:s.battle.enemies.map(e=>e.monsterId)};
   if(target.reason||control.reason){
    report.naturalChecks.push({...out,blocked:{candidate:target.reason??null,control:control.reason??null}});continue;
   }
   const a=target.game.party[slot],b=control.game.party[slot],hp=Math.min(a.hp,b.hp),mp=Math.min(a.mp,b.mp);
   a.hp=b.hp=hp;a.mp=b.mp=mp;
   const cfg={node:s.site,floor:s.floor,id:'natural'};
   const x=trials.map(i=>simulate(target,cfg,i,s.battle)),y=trials.map(i=>simulate(control,cfg,i,s.battle));
   report.naturalChecks.push({...out,memberLevel:a.lv,hp,mp,candidate:{...summarize(x),spent:target.spent,gear:target.gear,loadout:target.loadout},
    control:{...summarize(y),spent:control.spent,gear:control.gear,loadout:control.loadout},paired:pair(x,y)});
  }
 }
}
console.log(JSON.stringify(report,null,2));

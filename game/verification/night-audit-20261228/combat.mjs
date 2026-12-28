// Fixed-kit diagnostic on current production engine. Legal minted gear, not earned campaign.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {formations,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules, startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty,continueRun} from '../../js/dungeon.js';
import {createBattle,makeEnemy,battleRewards} from '../../js/battle.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {maxHp,maxMp,canEquip,gearDef,equipmentRequiredLevel} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill,usedCapacity,capacity,equipSkill} from '../../js/growth.js';
import {rollOrdinaryBattleGear} from '../../js/drop-refresh.js';
import {affixSlotCountV4,isAffixV4Gear,dungeonProfileV4} from '../../js/affix-design-v4.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {itemShopStock,buyItem} from '../../js/town.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../difficulty-step5/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';
import {CHAMPION_TIERS} from '../../js/arena-champions.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';

const mode=process.env.MODE??'field';
const draws=+(process.env.DRAWS??3),salt=+(process.env.SALT??92801), stars=process.argv.slice(2).map(Number);
const accs=(process.env.ACC??'1').split(',').map(Number), gaps=(process.env.GAPS??'0').split(',').map(Number);
const stages=(process.env.STAGES??'S2').split(',');
const roleFilter=process.env.ROLES?new Set(process.env.ROLES.split(',')):null;
const sites=process.env.SITES?new Set(process.env.SITES.split(',')):null;
const load=await loadLiveData(), d=liveStats(load), rules=activeWorldEnemyCombatRules(load);
assert.equal(load.balance.loot_refresh.adventureV4.enabled,true);
const jobSets={
 standard:defaultPartySpecs(d).map(m=>m.job),
 physical:['warrior','knight','monk','thief','hunter','white_mage'],
 magic:['knight','white_mage','black_mage','black_mage','bard','hunter'],
 support:['knight','knight','white_mage','bard','black_mage','thief'],
};
const jobs=jobSets[process.env.JOBS??'standard'];assert(jobs);
const roleOrder=['normal','strong','midboss','boss','bounty'];
const getRole=foes=>roleOrder[Math.max(...foes.map(e=>roleOrder.indexOf(currentEncounterRole(d,e))))];
const stagesCfg={S1:{rarity:0,enh:0},S2:{rarity:2,enh:3},S3:{rarity:3,enh:5}};
const preferredKinds={bard:['party_buff','ally_buff','cure','attack','passive'],warrior:['attack','self_buff','passive'],knight:['status','ally_buff','party_buff','attack','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],thief:['attack','status','debuff','passive'],hunter:['attack','debuff','status','passive'],black_mage:['attack','passive','debuff'],monk:['attack','self_buff','passive']};
const budget=lv=>apByLevel[Math.min(lv,70)];
function learn(d,m,lv,star) {
 m.ap=budget(process.env.FIXED_AP_BASE==='1'?(star-1)*10+5:lv);
 const choices=jobSkills(d,m.job,m).sort((a,b)=>{
   const pref=preferredKinds[m.job], p=s=>s.isFinal?100:(pref.includes(s.kind)?pref.indexOf(s.kind)*5:40)+Math.min(4,s.stage??0);
   return p(a)-p(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id);
 });
 for(let j=0;j<500;j++){
  const s=choices.find(s=>!learnBlock(d,m,s));
  if(s){learnAndEquipSkill(d,m,s.id);continue;}
  const u=choices.find(s=>!upgradeSkillBlock(d,m,s));
  if(u){upgradeSkill(d,m,u.id);continue;}
  break;
 }
 assert(m.ap>=0); const used=usedCapacity(d,m),cap=capacity(d,m);assert(used.actions<=cap.actions&&used.passives<=cap.passives);
}
const cache=new Map();
function setup(star,gap,stage,lv) {
 const gearStar=Math.max(1,star-gap),key=[star,gap,stage,lv].join('/');
 if(cache.has(key))return structuredClone(cache.get(key));
 const specs=defaultPartySpecs(d).map((m,i)=>({...m,job:jobs[i]}));
 const g=createNewGame(d,specs);
 const {rarity,enh}=stagesCfg[stage];
 const generation={affixDesignVersion:4,introEquipmentTrial:true,cloakAccessoryTrial:true,ordinaryWeights:Array.from({length:7},(_,i)=>i===rarity?100:0)};
 for(const [i,m] of g.party.entries()){
  m.lv=lv;m.xp=0;
  const j=d.jobsById.get(m.job),weaponKind=j.startWeapon,armor=j.startArmorWeight;
  m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
  const slots=['weapon','body','offhand','head','arm','cloak','accessory1','accessory2'];
  for(const slot of slots) {
   const category=['body','head','arm'].includes(slot)?'armor':slot==='offhand'?'shield':slot.startsWith('accessory')?'accessory':slot;
   if(slot==='offhand'&&!['warrior','knight','thief','white_mage','bard'].includes(m.job))continue;
   const kinds=category==='weapon'?weaponKind:category==='armor'?armor+':'+slot:category==='shield'?(m.job==='knight'?'shield':'small_shield'):null;
   const rng=rngFor(seedFor('mint',salt,i,slot,rarity)); // same random seed across gaps
   for(let q=0;q<45;q++){
    let piece;
    try{[piece]=rollOrdinaryBattleGear(d,g,gearStar,rng,row=>(row.category===category&&(!kinds||row.kind===kinds))?1:0,generation,1);}
    catch(e){if(/装備候補/.test(e.message))break;throw e;}
    if(!piece)break;
    const def=gearDef(d,piece);
    if(def.star!==gearStar||!(def.slot===slot||category===def.slot))continue;
    if(slot==='weapon'&&m.job==='knight'&&def.individualHands===2)continue;
    if(slot==='accessory2'&&m.equip.accessory1?.id===piece.id)continue;
    piece.enh=enh;
    assert.equal(piece.rarity,RARITY_FIRST_IDS[rarity]);assert(isAffixV4Gear(piece));assert.equal(Object.keys(piece.affixes).length,affixSlotCountV4(piece.rarity));
    assert(lv>=equipmentRequiredLevel(def,d));
    if(canEquip(d,m,slot,piece).ok){m.equip[slot]=piece;break;}
   }
   if(slot==='weapon'||slot==='body'||(slot==='offhand'&&m.job==='knight'))assert(m.equip[slot],key+' '+m.job+' missing '+slot);
  }
  learn(d,m,lv,star);
  assert(equipmentWeight(d,m).ok);
  // Explicit taunt equipped if licensed; otherwise report no use.
  if(m.job==='knight'&&m.learned.includes('V2-knight-A06')&&!m.loadout.actions.includes('V2-knight-A06')){
   // Never silently bypass actual capacity, report when standard fixture leaves it unequipped.
  }
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 }
 // Fixed consumable budget, not claimed earned. Real purchase.
 g.gold=Math.max(10000,Math.ceil((d.economy.get(star)?.run_income??10000)*2));g.items={};
 const stock=itemShopStock(d,g);
 if(process.env.SUPPLY_POLICY==='mixed'){
 for(const [id,count] of [['vital_m',3],['mana_m',3],['vital_all',1]]){const v=stock.find(x=>x.item.id===id);if(v&&g.gold>=v.price*count)buyItem(d,g,id,count);}
 }
 for(const [effect,n] of [['heal_hp_pct',6],['heal_mp_pct',6],['revive_pct',2]]){
  const choices=stock.filter(x=>x.item.effect===effect||x.item.effect===effect.replace('_pct','')).sort((a,b)=>b.item.value-a.item.value||a.price-b.price);
  const item=choices.find(x=>x.price<=g.gold*.2);
  if(item)buyItem(d,g,item.item.id,Math.min(n,Math.floor(g.gold*.3/item.price)));
 }
 for(const {item,price} of stock.filter(x=>x.item.effect==='cure_status'))if(price<=g.gold*.05)buyItem(d,g,item.id,1);
 cache.set(key,structuredClone(g));return g;
}
function pack(r){return {outcome:r.outcome,q:r.questions,correct:r.correct,rounds:r.rounds,hp:r.hpRemainingPct,mp:r.mpRemainingPct,ko:r.endingKnockouts,knockouts:r.knockouts,items:r.itemsUsed,blocked:r.blocked,enemyActions:r.enemyActions,incapacitations:r.incapacitations,hpSpent:r.hpSpent,mpSpent:r.mpSpent,initialDamagePct:r.initialDamagePct};}
function fight(data,g,b,seed,acc, policy='standard'){
 let tauntUses=0,tauntNew=0, skills={};
 const telemetry={dealt:0,received:0,hpRecovered:0,mpRecovered:0,evaded:0};
 globalThis.__championMemo=true;
 try {
 const r=runBattle(data,g,b,seed,acc,'standard',{maxQuestions:240,answerCorrelation:Number(process.env.ANSWER_CORRELATION??0),onAction:a=>{if(a.skillId==='V2-knight-A06')tauntUses++;if(a.skillId)skills[a.skillId]=(skills[a.skillId]??0)+1;},onStatusEnter:e=>{if(e.side==='enemy'&&e.id==='taunt')tauntNew++;},onHit:process.env.TELEMETRY==='1'?(h)=>{if(h.target.side==='enemy'&&h.source?.side==='ally')telemetry.dealt+=h.damage??0;if(h.target.side==='ally'){telemetry.received+=h.damage??0;if(h.resource==='HP')telemetry.hpRecovered+=h.recovery??0;if(h.resource==='MP')telemetry.mpRecovered+=h.recovery??0;telemetry.evaded+=Number(Boolean(h.evaded));}}:null,priorityDiagnostic:{guardOnVisibleWarning:true,explicitTaunt:policy==='taunt'||policy==='modern',modernRecovery:policy==='modern',selectiveTaunt:policy==='selective'}});
 return {...pack(r),...(process.env.ANSWER_CORRELATION!==undefined?{answerCorrelation:Number(process.env.ANSWER_CORRELATION),longestWrongRun:r.longestWrongRun}:{}),tauntUses,tauntNew,skills,...(process.env.TELEMETRY==='1'?telemetry:{})};
 }finally{globalThis.__championMemo=false;}
}
function print(row){console.log(JSON.stringify(row));}
// Append-only resume with exact condition key. Only use with same command/seed.
const recordKey=row=>[row.star,row.gap,row.stage,row.lv,row.jobs,row.site,row.role,row.seed,row.acc].join('/');
const done=new Set(process.env.RESUME?readFileSync(process.env.RESUME,'utf8').split('\n').flatMap(line=>{try{return [recordKey(JSON.parse(line))]}catch{return []}}):[]);
const seen=row=>done.has(recordKey(row));

for(const star of stars){
 const lv=Math.max(1,Math.min(120,(star-1)*10+5+Number(process.env.LEVEL_OFFSET??0)));
 const nodes=d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star&&(!sites||sites.has(n.id))).sort((a,b)=>a.id.localeCompare(b.id));
 for(const gap of gaps.filter(n=>n<star))for(const stage of stages){
 const sample=setup(star,gap,stage,Math.max(lv,(star-gap-1)*10));
 const base={star,gap,stage,lv:sample.party[0].lv,jobs:process.env.JOBS??'standard'};
 if(process.env.FIXTURE_LOG==='1')console.error(JSON.stringify({base,slots:sample.party.map(m=>({job:m.job,apSpent:budget(process.env.FIXED_AP_BASE==='1'?(star-1)*10+5:m.lv)-m.ap,loadout:m.loadout,equip:m.equip,weight:equipmentWeight(d,m)})),items:sample.items}));
 if(mode==='arena'){
  for(const tier of [CHAMPION_TIERS[star-1],JOB_ARENA_TIERS.find(x=>x.rank===star)].filter(Boolean))for(const acc of accs)for(let i=0;i<draws;i++){
   const l=tier.recommendedLevel;const g=setup(star,gap,stage,Math.max(l,(star-gap-1)*10)),seed=seedFor('arena',salt,tier.id,i);
   if(seen({...base,lv:g.party[0].lv,site:tier.id,role:tier.id.includes('champion')?'champion':'job-arena',seed,acc}))continue;
   const foes=[makeEnemy(d,tier.enemyId,{lv:l,boss:true})];
   const b=createBattle(d,g,{enemies:foes,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null});
   print({...base,lv:g.party[0].lv,site:tier.id,role:tier.id.includes('champion')?'champion':'job-arena',seed,acc,...fight(d,g,b,seed,acc,process.env.POLICY)});
  }continue;
 }
 for(const node of nodes){
  if(mode==='route'){
   const stone=load.worldRoutes.stones.find(s=>s.region===(node.region??1));
   for(const acc of accs)for(let i=0;i<draws;i++){
    const g=structuredClone(sample),seed=seedFor('route',salt,node.id,i);
    if(seen({...base,site:node.id,role:'route',seed,acc}))continue;
    if(!g.worldJourney.stones.includes(stone.id))g.worldJourney.stones.push(stone.id);
    if(!g.worldJourney.seen.includes(node.key))g.worldJourney.seen.push(node.key);
    const quote=quoteAdventureEffectsV4(g,adventureContextV4(load,g,node.id),[]);
    const session=new GameSession({storage:new MemoryStorage()});session.startNew(g);
    startRun(load,session,{dungeonId:node.id,stoneId:'00',worldStoneId:stone.id,seed,adventureSelection:[],adventureQuote:quote});
    let outcome='incomplete', battles=0, q=0,correct=0,wins=0,items=0,loot=0,grossG=0,bossEntry=null, hp=100,mp=100,tauntUses=0,tauntNew=0, floor=0,bountyOffered=0,bountyBattles=0,lastRole=null;
    for(let step=0;session.run&&step<node.battles*5+20;step++){
     flushPendingLoot(load,session);const r=session.run;floor=r.floor;
     if(r.state==='cleared'){returnToTown(load,session);outcome='clear';break;}
     if(r.state==='bounty_choice'){bountyOffered++;chooseWorldBounty(load,session,process.env.BOUNTY==='challenge'?'challenge':'skip',r.bountyEncounter.instanceId);continue;}
     if(r.state==='return_point'){continueRun(session);continue;}
     if(!r.battle){const c=emptyCost();useInterBattleItems(load,session.game,'standard',c,maxHp);items+=c.itemsUsed; startNextBattle(load,session);if(!session.run.battle)continue;}
     const b=session.run.battle;
     lastRole=getRole(b.enemies);bountyBattles+=Number(b.encounterKind==='bounty');
     if(bossEntry===null&&b.enemies.some(e=>e.boss))bossEntry={hp:session.game.party.reduce((a,m)=>a+m.hp,0)/session.game.party.reduce((a,m)=>a+maxHp(load,m),0),mp:session.game.party.reduce((a,m)=>a+m.mp,0)/session.game.party.reduce((a,m)=>a+maxMp(load,m),0)};
     const res=fight(load,session.game,b,seedFor(seed,battles),acc,process.env.POLICY);battles++;q+=res.q;correct+=res.correct;items+=res.items;hp=res.hp;mp=res.mp;tauntUses+=res.tauntUses;tauntNew+=res.tauntNew;
     if(res.outcome==='timeout'){outcome='timeout';break;}
     const settled=afterBattle(load,session);
     if(res.outcome!=='win'){outcome=res.outcome;break;}wins++;grossG+=settled.loot?.gold??0;loot+=settled.loot?.gear?.length??0;
    }
    print({...base,site:node.id,seed,acc,role:'route',outcome,battles,q,correct,wins,items,loot,grossG,netG:session.game.gold-sample.gold,bossEntry,hp,mp,tauntUses,tauntNew,floor,bountyPolicy:process.env.BOUNTY??'skip',bountyOffered,bountyBattles,lastRole});
   }
   continue;
  }
  const pools=formations(d,node,draws,salt);
  for(const [role,entries] of Object.entries(pools)){
   if(roleFilter&&!roleFilter.has(role))continue;
   for(const row of entries){assert.equal(role,getRole(row.foes));
    for(const acc of accs){
     const g=structuredClone(sample),seed=seedFor('field',salt,node.id,row.seed);
     if(seen({...base,site:node.id,role,seed,acc}))continue;
     const b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:node.id,floor:row.floor}),seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null});
     print({...base,site:node.id,region:node.region,role,seed,acc,floor:row.floor,enemyN:b.enemies.length,enemyLv:Math.max(...b.enemies.map(e=>e.lv)),...fight(d,g,b,seed,acc,process.env.POLICY)});
    }
   }
  }
 }
 }
}

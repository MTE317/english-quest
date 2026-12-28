// Verification only: fixed legal kits, staged test-only arena unlock, no earned campaign claims.
// Derived from the current S1 fixed-kit harness in night-audit-20261228/combat.mjs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {formations,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle,canAct,battleMaxHp,actionOptions,enemyCanAct,enemyIntent,collectBattleHits,nextTurn,prepareQuizAction,setPending,resolvePending,targetKind} from '../../js/battle.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {maxHp,maxMp,canEquip,gearDef,equipmentRequiredLevel} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {changeJob,availableJobs,jobSkills,learnBlock,learnSkill,equipBlock,equipSkill,upgradeSkillBlock,upgradeSkill,usedCapacity,capacity,learnedSkillLevel} from '../../js/growth.js';
import {rollOrdinaryBattleGear} from '../../js/drop-refresh.js';
import {affixSlotCountV4,isAffixV4Gear} from '../../js/affix-design-v4.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {itemShopStock,buyItem} from '../../js/town.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {JOB_ARENA_TIERS,grantArenaJobs} from '../../js/arena-jobs.js';
import {rngFor,chooseAction} from '../../../sim/balance.mjs';
import {branchAction} from '../growth-step2/branches-policy.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
const raw=await loadLiveData(),d=liveStats(raw),rules=activeWorldEnemyCombatRules(raw);
assert.equal(d.jobs.length,50);assert.equal(raw.materialCleanupVersion,2);
const groups=[
 ['warrior','monk','dark_knight','berserker','samurai','ascetic','executioner','pirate','hero','demon_lord','sword_saint','overlord'],
 ['knight','paladin','gladiator','dragoon','puppeteer','machinist'],
 ['thief','hunter','ninja','assassin','bounty_hunter','gunner','beastmaster','jester','gambler','archaeologist'],
 ['black_mage','spellblade','elementalist','witch','hexer','necromancer','onmyoji','summoner','druid','astrologer','alchemist','sage'],
 ['white_mage','warrior_monk','shrine_maiden','apothecary','saint'],
 ['bard','dancer','strategist','merchant','cook'],
];
const roster=['warrior','knight','thief','black_mage','white_mage','bard'],roleNames=['physical','defense','utility','magic','healing','support'];
const slotByJob=Object.fromEntries(groups.flatMap((js,i)=>js.map(j=>[j,i])));
assert.deepEqual([...d.jobs.map(j=>j.id)].sort(),Object.keys(slotByJob).sort());
// Verification-only analytical insertion: preserve real healer/knight where the
// niche job is intended to complement, not replace it. Baselines unchanged.
const slotsOverride=JSON.parse(process.env.SLOT_OVERRIDE??'{}');
for(const [job,slot] of Object.entries(slotsOverride)){
 assert(job in slotByJob && !roster.includes(job) && Number.isInteger(slot) && slot>=0&&slot<roster.length,job);
 slotByJob[job]=slot;
}

const star=+(process.env.STAR??6),lv=(star-1)*10+5,AP=+(process.env.AP??2300),rarity=+(process.env.RARITY??2),enh=+(process.env.ENH??3),draws=+(process.env.DRAWS??4),salt=+(process.env.SALT??92851),acc=+(process.env.ACC??1),policy=process.env.POLICY??'role';
const scenarios=process.env.SCENARIOS?process.env.SCENARIOS.split(',').map(x=>{const [site,role]=x.split(':');return{site,role};}):[{site:'map5_ancient_city_heart',role:'normal'},{site:'map5_central_elevator',role:'boss'},{site:'map10_frozen_lake',role:'boss'}];
const candidates=(process.env.JOBS?new Set(process.env.JOBS.split(',')):new Set(d.jobs.map(j=>j.id)));
for(const id of [...candidates]){assert(id in slotByJob,id);candidates.add(roster[slotByJob[id]]);}
const generation={affixDesignVersion:4,introEquipmentTrial:true,cloakAccessoryTrial:true,ordinaryWeights:Array.from({length:7},(_,i)=>i===rarity?100:0)};
const ordinaryKinds=new Set(['attack','fixed_damage','delayed','jump']);const healKinds=new Set(['heal','heal_all','cure','cure_all','revive']);
const tacticalKinds=new Set(['status','debuff','party_buff','ally_buff','self_buff','mp_give','imbue']);
// Role-first selection reserves an attack, then core low-ID skill, key role actions,
// remaining skills; active and passive have distinct capacity budgets.
function skillsFor(m,slot){
 m.ap=AP;m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:null,ultimates:[]};m.masteredJobs=[];
 const all=jobSkills(d,m.job,m),n=s=>Number(s.id.slice(-2));
 const typeOrder=s=>s.isFinal?100:s.kind==='passive'?30+n(s)/100:slot===4&&healKinds.has(s.kind)?n(s)/100:[1,5].includes(slot)&&tacticalKinds.has(s.kind)?1+n(s)/100:ordinaryKinds.has(s.kind)?2+n(s)/100:3+n(s)/100;
 const order=[...all].sort((a,b)=>typeOrder(a)-typeOrder(b)||a.id.localeCompare(b.id));
 // Prefer signature resource enablers and role attack/heal before expensive options.
 const core=order.find(s=>!s.isFinal&&s.id.endsWith('-A01'));
 const attack=order.find(s=>ordinaryKinds.has(s.kind)&&!s.isFinal);
 const heal=slot===4?order.find(s=>s.kind==='heal'&&!s.isFinal):null;
 for(const s of [...new Set([core,heal,attack].filter(Boolean))])if(!learnBlock(d,m,s))learnSkill(d,m,s.id);
 // Core active and passive spread, then finish remaining prerequisites and skills.
 for(let it=0;it<20;it++){
  const before=m.learned.length;
  for(const s of order.filter(s=>!s.isFinal&&(s.kind==='passive'||s.apToLearn<=70)))if(!learnBlock(d,m,s))learnSkill(d,m,s.id);
  for(const s of order)if(!learnBlock(d,m,s))learnSkill(d,m,s.id);
  if(m.learned.length===before)break;
 }
 for(const s of [...new Set([core,heal,attack,...order].filter(Boolean))])if(!equipBlock(d,m,s))equipSkill(d,m,s.id);
 // Round-robin strengthening of equipped skills, not one skill's full upgrades first.
 for(let round=0;round<20;round++){
  const ap=m.ap;
  for(const s of order.filter(s=>m.loadout.actions.includes(s.id)||m.loadout.passives.includes(s.id)))if(!upgradeSkillBlock(d,m,s))upgradeSkill(d,m,s.id);
  if(m.ap===ap)break;
 }
 const used=usedCapacity(d,m),cap=capacity(d,m);
 assert(m.ap>=0&&used.actions<=cap.actions&&used.passives<=cap.passives);assert(m.loadout.actions.every(id=>!equipBlock(d,m,d.skills.get(id))||m.loadout.actions.includes(id)));
 return {apSpent:AP-m.ap,learned:m.learned.length,capacity:used,loadout:structuredClone(m.loadout)};
}
function outfit(g,m,slot){
 const j=d.jobsById.get(m.job),weaponKind=j.startWeapon,armor=j.startArmorWeight;
 m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
 const slots=['weapon','body',...(slot===1?['offhand']:[]),'head','arm',...(slot!==1?['offhand']:[]),'cloak','accessory1','accessory2'];
 for(const s of slots){
  const category=['body','head','arm'].includes(s)?'armor':s==='offhand'?'shield':s.startsWith('accessory')?'accessory':s;
  const kinds=category==='weapon'?weaponKind:category==='armor'?armor+':'+s:category==='shield'?(slot===1?'shield':'small_shield'):null;
  const r=rngFor(seedFor('role-kit',92852,slot,s,rarity));
  for(let q=0;q<45;q++){
   let piece;try{[piece]=rollOrdinaryBattleGear(d,g,star,r,row=>(row.category===category&&(!kinds||row.kind===kinds))?1:0,generation,1);}catch(e){if(/装備候補/.test(e.message))break;throw e;}
   if(!piece)break;const def=gearDef(d,piece);
   if(def.star!==star||!(def.slot===s||category===def.slot))continue;
   if(s==='weapon'&&slot===1&&['knight','paladin'].includes(m.job)&&def.individualHands===2)continue;
   if(s==='accessory2'&&m.equip.accessory1?.id===piece.id)continue;
   piece.enh=enh;
   assert.equal(piece.rarity,RARITY_FIRST_IDS[rarity]);assert(isAffixV4Gear(piece));assert.equal(Object.keys(piece.affixes).length,affixSlotCountV4(piece.rarity));assert(lv>=equipmentRequiredLevel(def,d));
   if(canEquip(d,m,s,piece).ok){m.equip[s]=piece;break;}
  }
  if(s==='weapon'||s==='body'||(s==='offhand'&&m.job==='knight'))assert(m.equip[s],m.job+' missing '+s);
 }
 assert(equipmentWeight(d,m).ok);m.hp=maxHp(d,m);m.mp=maxMp(d,m);
}
function baseGame(){
 const g=createNewGame(d,defaultPartySpecs(d).map((m,i)=>({...m,job:roster[i]})));
 // Test fixture explicitly simulates prior arena clears, never bypasses job unlock
 // predicates in natural campaign or consumes real user-save data.
 for(const tier of JOB_ARENA_TIERS){g.cleared[tier.gateSiteId]=1;grantArenaJobs(d,g,tier.id);}
 assert.equal(availableJobs(d,g).length,50);
 for(const [i,m] of g.party.entries()){m.lv=lv;m.xp=0;outfit(g,m,i);skillsFor(m,i);m.hp=maxHp(d,m);m.mp=maxMp(d,m);}
 g.gold=Math.max(10000,Math.ceil((d.economy.get(star)?.run_income??10000)*2));g.items={};
 const stock=itemShopStock(d,g);
 for(const [id,count] of [['vital_m',3],['mana_m',3],['vital_all',1]]){const item=stock.find(x=>x.item.id===id);if(item&&g.gold>=item.price*count)buyItem(d,g,id,count);}
 for(const [effect,n] of [['heal_hp_pct',6],['heal_mp_pct',6],['revive_pct',2]]){
  const q=stock.filter(x=>x.item.effect===effect||x.item.effect===effect.replace('_pct','')).sort((a,b)=>b.item.value-a.item.value||a.price-b.price).find(x=>x.price<=g.gold*.2);
  if(q)buyItem(d,g,q.item.id,Math.min(n,Math.floor(g.gold*.3/q.price)));
 }
 for(const {item,price} of stock.filter(x=>x.item.effect==='cure_status'))if(price<=g.gold*.05)buyItem(d,g,item.id,1);
 return g;
}
const base=baseGame();
function fixture(job){const g=structuredClone(base),slot=slotByJob[job],m=g.party[slot];if(m.job!==job){m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));changeJob(d,g,slot,job);outfit(g,m,slot);skillsFor(m,slot);m.hp=maxHp(d,m);m.mp=maxMp(d,m);}return {g,slot};}
// Same action heuristic as current S1 via chooseAction and branchAction, plus
// clearly labelled role-aware tactical probe (does not anticipate RNG).
const controls=new Set(['sleep','freeze','stun','paralysis','confusion','charm','bind','fear','seal','silence','petrify','taunt']);
const firstLive=b=>b.enemies.findIndex(enemyCanAct);
function normalize(g,b,raw,a){
 const i=b.turn.i,m=g.party[i];if(a.type==='landing')return {...a,target:b.enemies[a.target]?.hp>0?a.target:firstLive(b)};
 if(!['skill','item'].includes(a.type))return a;
 const entry=a.type==='skill'?[...raw.skills,...(raw.ultimate?[raw.ultimate]:[])].find(x=>x.skill.id===a.skillId):null;
 if(entry?.reason||(a.type==='skill'&&!entry))return null;
 if(entry?.elements?.length&&!entry.elements.includes(a.element))a={...a,element:entry.elements.find(el=>b.enemies.some(e=>e.hp>0&&(e.weak?.includes(el)||e.strongWeak?.includes(el))))??entry.elements[0]};
 if(entry?.natureChoices?.length&&a.resourceIndex==null)a={...a,resourceIndex:entry.natureChoices[0].index};
 if((entry?.itemChoices?.length||entry?.civicItems?.length)&&!a.itemId)a={...a,itemId:(entry.itemChoices?.[0]??entry.civicItems?.[0]).id};
 const skill=entry?.skill,r=skill?.effect?.rules??{},living=g.party.flatMap((u,j)=>u.hp>0&&!b.allies[j].statuses?.petrify?[j]:[]);
 if(r.civic_transfer||r.proxy_attack){a={...a,sourceTarget:living.find(j=>j!==i)};if(a.sourceTarget==null)return null;}
 if(r.move_blessing)return null; // not implemented by this AI
 const foes=b.enemies.flatMap((e,j)=>enemyCanAct(e)&&!entry?.targetReasons?.[j]?[j]:[]);
 if(!foes.length)return null;
 if(skill?.effect?.select_targets)a={...a,targets:[...new Set([a.target,...foes])].filter(j=>foes.includes(j)).slice(0,skill.effect.target_limit??foes.length)};
 const tk=targetKind(d,a,m,b);
 if(tk==='enemy'&&!foes.includes(a.target))a={...a,target:foes[0]};
 if(tk==='self')a={...a,target:i};
 if(tk==='ally'||tk==='ko_ally'){
  const eligible=(tk==='ally'?living:g.party.flatMap((u,j)=>u.hp<=0?[j]:[])).filter(j=>!entry?.allyTargetReasons?.[j]&&j!==a.sourceTarget&&!(j===i&&(r.cover?.target==='selected'||skill?.kind==='mp_give')));
  if(!eligible.length)return null;if(!eligible.includes(a.target))a={...a,target:eligible[0]};
 }
 if(r.kill_followup)a={...a,secondaryTarget:foes.find(j=>j!==a.target)??null};
 return a;
}
function pick(g,b,raw,slot,blacklisted){
 const i=b.turn.i,member=g.party[i],al=b.allies[i],boss=b.enemies.findIndex(e=>e.hp>0&&e.boss),alive=g.party.flatMap((m,j)=>m.hp>0&&!b.allies[j].statuses.petrify?[{j,ratio:m.hp/battleMaxHp(d,g,b,j)}]:[]).sort((a,z)=>a.ratio-z.ratio),weak=alive[0];
 const filtered={...raw,skills:raw.skills.filter(x=>!blacklisted.has(`${i}:${x.skill.id}`)&&!x.itemChoices?.length&&!x.civicItems?.length&&!x.natureChoices?.length)};
 let action=chooseAction(d,g,b,filtered,{supportAware:true});
 action=branchAction(d,g,b,filtered,action,{guard:true,alchemy:false},{guardWindows:0,alchemyAttempts:0,alchemyUsed:0});
 if(action.type!=='item'&&action.type!=='landing'&&!healKinds.has(d.skills.get(action.skillId)?.kind)&&boss>=0){
  const taunt=filtered.skills.find(x=>!x.reason&&x.skill.effect.rules?.taunt&&!b.enemies[boss].statuses?.taunt);
  if(taunt&&[1].includes(slotByJob[member.job])&&member.hp>=battleMaxHp(d,g,b,i)*.6)action={type:'skill',skillId:taunt.skill.id,target:boss};
  else if(filtered.ultimate&&!filtered.ultimate.reason&&ordinaryKinds.has(filtered.ultimate.skill.kind)&&!blacklisted.has(`${i}:${filtered.ultimate.skill.id}`))action={type:'skill',skillId:filtered.ultimate.skill.id,target:boss};
  // Role-aware A/B support probe; does not assign invented effects.
  if(policy==='role'&&i===slot){
   const valid=raw.skills.filter(x=>!x.reason&&!blacklisted.has(`${i}:${x.skill.id}`));
   const sig=id=>valid.find(x=>x.skill.id.endsWith('-'+id));
   let row=null,target=boss;
   if(member.job==='puppeteer')row=sig(al.puppet?.hp>0||al.stagecraftPuppet?.hp>0?'A02':'A01');
   if(member.job==='machinist')row=sig(al.machine?.hp>0||al.industryMachine?.hp>0?'A02':'A01');
   // Avoid repeatedly applying a buff already active. Do not claim successful support
   // if the actual action rejects or the effect has no recipient.
   if(!row&&slot===1&&weak?.ratio<.75){row=valid.find(x=>x.skill.effect.rules?.cover?.target==='selected'&&!al.masterCover);target=weak.j;}
   if(!row&&['merchant','cook','strategist','dancer','bard','archaeologist','druid'].includes(member.job)&&b.round<=2){
    row=valid.find(x=>['party_buff','ally_buff','debuff'].includes(x.skill.kind)&&!(al.masterEffects?.[x.skill.id]));target=row&&['party_buff','ally_buff'].includes(row.skill.kind)?weak?.j??i:boss;
   }
   if(row)action=normalize(g,b,raw,{type:'skill',skillId:row.skill.id,target})??action;
  }
 }
 if(['attack','skill'].includes(action.type)&&b.enemies.some(e=>e.hp>0&&enemyIntent(d,e,b.round).warning)&&member.hp/battleMaxHp(d,g,b,i)<.70&&!healKinds.has(d.skills.get(action.skillId)?.kind)&&!(al.redesignGuard?.through>=b.round))action={type:'redesignGuard'};
 return normalize(g,b,raw,action)??{type:'attack',target:firstLive(b)};
}
function fight(sample,row,node,seed){
 const g=structuredClone(sample.g),slot=sample.slot,b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:node.id,floor:row.floor}),seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null});
 const answer=rngFor(seed^0x5f3759df),t={questions:0,correct:0,rounds:0,slotTurns:0,roleDamage:0,roleDamageTaken:0,roleHPRecoveredOnAction:0,roleMPRecoveredOnAction:0,roleMpSpent:0,roleControls:0,coverEvents:0,roleItems:0,roleEvades:0,damageTotal:0,damageTaken:0,recoveryTotal:0,enemyActions:0,uses:{},legal:{},rejected:0,roleRejected:0,blockedTypes:{}};
 const add=(o,k)=>o[k]=(o[k]??0)+1;
 const blacklisted=new Set(),init=g.party.map(m=>({hp:m.hp,mp:m.mp}));
 const observe=(fn,actor=null)=>{let r;const prior=b.allies[slot].lastCoverClock;for(const hit of collectBattleHits(b,()=>{r=fn();},{recoveries:true,evasions:true})){
   if(hit.target.side==='enemy'&&hit.source?.side==='ally'){t.damageTotal+=hit.damage??0;if(hit.source.i===slot)t.roleDamage+=hit.damage??0;}
   if(hit.target.side==='ally'){if(hit.source?.side==='enemy'){t.damageTaken+=hit.damage??0;if(hit.target.i===slot)t.roleDamageTaken+=hit.damage??0;}if(hit.evaded&&hit.target.i===slot)t.roleEvades++;if(hit.resource==='HP'){t.recoveryTotal+=hit.recovery??0;if(actor===slot)t.roleHPRecoveredOnAction+=hit.recovery??0;}if(hit.resource==='MP'&&actor===slot)t.roleMPRecoveredOnAction+=hit.recovery??0;}
  }t.coverEvents+=Number(prior!==b.allies[slot].lastCoverClock);return r;};
 // Use the engine itself for all turn timing, action validation and answer effects.
 globalThis.__championMemo=true;
 try{for(let ticks=0;!b.result&&t.questions<240&&ticks++<1640;){
  const turn=observe(()=>nextTurn(d,g,b,{onEnemyAction(){t.enemyActions++;}}));if(!turn)break;if(!observe(()=>prepareQuizAction(d,g,b)))continue;
  const i=b.turn.i,m=g.party[i],options=actionOptions(d,g,b,i),a=pick(g,b,options,slot,blacklisted),beforeMp=m.mp;
  if(i===slot){t.slotTurns++;for(const x of [...options.skills,...(options.ultimate?[options.ultimate]:[])].filter(x=>!x.reason))add(t.legal,x.skill.id);}
  const previous=b.enemies.map(e=>new Set(Object.keys(e.statuses??{}))),ok=answer()<acc;
  setPending(b,a,{wordId:'role-night-screen'});const result=observe(()=>resolvePending(d,g,b,ok),i);t.questions++;t.correct+=Number(ok);
  if(result?.blocked){t.rejected++;if(i===slot)t.roleRejected++;add(t.blockedTypes,String(result.blocked));if(a.skillId)blacklisted.add(`${i}:${a.skillId}`);else throw Error(`blocked non-skill ${result.blocked}`);}
  else if(i===slot){add(t.uses,a.skillId??a.type);t.roleMpSpent+=Math.max(0,beforeMp-m.mp);t.roleItems+=Number(a.type==='item');t.roleControls+=b.enemies.reduce((s,e,k)=>s+Object.keys(e.statuses??{}).filter(id=>controls.has(id)&&!previous[k].has(id)).length,0);}
 }}finally{globalThis.__championMemo=false;}
 return {...t,outcome:b.result??'timeout',rounds:b.round,roleHp:g.party[slot].hp,roleMp:g.party[slot].mp,roleHpPct:g.party[slot].hp/maxHp(d,g.party[slot]),roleMpPct:g.party[slot].mp/maxMp(d,g.party[slot]),partyHpPct:g.party.reduce((s,m)=>s+Math.max(m.hp,0),0)/g.party.reduce((s,m)=>s+maxHp(d,m),0),partyMpPct:g.party.reduce((s,m)=>s+Math.max(m.mp,0),0)/g.party.reduce((s,m)=>s+maxMp(d,m),0),alive:g.party.filter((m,j)=>canAct(g,b,j)).length,enemyHpLeft:b.enemies.reduce((s,e)=>s+Math.max(e.hp,0),0),itemsUsed:Object.entries(sample.g.items).reduce((s,[id,n])=>s+Math.max(0,n-(g.items[id]??0)),0)};
}
const dataRows=scenarios.map(cfg=>{const n=d.worldRoutes.nodes.find(n=>n.id===cfg.site);assert(n?.rank===star,cfg.site);const pool=formations(d,n,draws,salt)[cfg.role];assert(pool?.length,cfg.site);return{cfg,n,pool:pool.slice(0,draws)};});
const done=new Set(process.env.RESUME?readFileSync(process.env.RESUME,'utf8').split('\n').flatMap(line=>{try{const a=JSON.parse(line);return [`${a.job}/${a.site}/${a.role}/${a.seed}`]}catch{return[]}}):[]);
for(const job of d.jobs.map(j=>j.id).filter(id=>candidates.has(id))){
 const sample=fixture(job),slot=sample.slot,m=sample.g.party[slot];
 console.error(JSON.stringify({job,star,lv,AP,policy,slot,role:roleNames[slot],gear:m.equip,weight:equipmentWeight(d,m),apSpent:AP-m.ap,skills:m.learned.map(id=>[id,learnedSkillLevel(m,d.skills.get(id))]),loadout:m.loadout,items:sample.g.items,companionJobs:sample.g.party.map(x=>x.job)}));
 for(const {cfg,n,pool} of dataRows)for(const row of pool){const seed=seedFor('roles',salt,n.id,row.seed);if(done.has(`${job}/${n.id}/${cfg.role}/${seed}`))continue;
 const r=fight(sample,row,n,seed);console.log(JSON.stringify({job,slot,comparison:roster[slot],star,lv,AP,rarity:RARITY_FIRST_IDS[rarity],enh,policy,acc,site:n.id,role:cfg.role,seed,floor:row.floor,...r}));}
}

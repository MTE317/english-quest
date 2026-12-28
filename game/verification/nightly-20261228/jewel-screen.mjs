// Fixed-kit diagnostic on current production engine. Legal minted gear, not earned campaign.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {formations,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules, startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty,continueRun,combatIncenseSlots,updateAdventureCombatV4} from '../../js/dungeon.js';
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
import {adventureContextV4,quoteAdventureEffectsV4,ADVENTURE_SLOTS_V4,adventureCombatBuffsV4} from '../../js/adventure-effects-v4.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../difficulty-step5/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';
import {CHAMPION_TIERS} from '../../js/arena-champions.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';

import {materialASite,jewelFamily,jewelPayment} from '../../js/material-economy-a.js';
import {ADVENTURE_DESIGN_V4 as design} from '../../js/adventure-design-v4-data.js';
const load=await loadLiveData(),d=liveStats(load);
assert.equal(load.materialCleanupVersion,2);assert.equal(load.balance.loot_refresh.adventureV4.enabled,true);
const draws=Number(process.env.DRAWS??2),salt=Number(process.env.SALT??92901),stars=process.argv.slice(2).map(Number);
const accs=(process.env.ACC??'1,0.8').split(',').map(Number),stages=(process.env.STAGES??'S2').split(',');
const jobSets={
 standard:defaultPartySpecs(d).map(m=>m.job),
 physical:['warrior','knight','monk','thief','hunter','white_mage'],
 magic:['knight','white_mage','black_mage','black_mage','bard','hunter'],
 support:['knight','knight','white_mage','bard','black_mage','thief'],
};
const jobs=jobSets[process.env.JOBS??'standard'];assert(jobs);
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
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0);
const inc=(o,k,n=1)=>o[k]=(o[k]??0)+n;
function nodes(star){
 const ns=load.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
 const fixed=n=>Boolean(n.bossId||Object.keys(n.fixedBattles??{}).length||load.dungeonFloors.some(r=>r.dungeonId===n.id&&r.worldFixedEncounter));
 const best=xs=>[...xs].sort((a,b)=>Math.abs(a.level-(star*10-2))-Math.abs(b.level-(star*10-2))||Math.abs(a.battles-4)-Math.abs(b.battles-4)||a.id.localeCompare(b.id))[0];
 const first=best(ns.filter(n=>!fixed(n)))??best(ns), second=best(ns.filter(n=>n!==first&&fixed(n)))??best(ns.filter(n=>n!==first));
 return [first,second].filter(Boolean);
}
function select(node){
 const src={};
 for(const n of load.worldRoutes.nodes.filter(n=>!n.pending&&n.rank<=node.rank)){
  const id=materialASite(n.id)?.jewel;if(id)(src[id]??=[]).push({id:n.id,star:n.rank});
 }
 const el={},st={};
 const add=(ids,scale)=>{
  for(const id of ids){const skills=load.monsters.get(id)?.skillProfile?.skills??[],den=sum(skills,k=>k.weight??0)||1;
   for(const a of skills){const w=scale*(a.weight??0)/den,n=Number.isFinite(a.targets)?a.targets:a.targets==='all'?6:1;
    if(['attack','charge'].includes(a.kind)&&a.power>0)inc(el,a.element??'none',w*a.power*n);
    for(const x of a.ailments??[]){const group=Object.entries(design.statusGroups).find(([,ids])=>ids.includes(x.id))?.[0];if(group)inc(st,group,w*n*(x.rate??1));}
   }}
 };
 for(const row of load.dungeonFloors.filter(r=>r.dungeonId===node.id)){
  if(row.worldFixedEncounter){add(row.worldFixedEncounter.enemies,1);continue;}
  const f=row.worldEncounter?.formation;if(!f)continue;
  for(const [count,weight] of Object.entries(f.counts)){const pat=f.patterns.filter(p=>p.count===Number(count)),den=sum(pat,p=>p.weight)||1;for(const p of pat)add(p.enemies,weight*p.weight/(100*den));}
 }
 const ranked=(prefix,keys,scores)=>keys.filter(x=>src[prefix+x]).sort((a,b)=>(scores[b]??0)-(scores[a]??0)||a.localeCompare(b));
 const ward=ranked('ward:',Object.keys(design.otherEffects.element_guard),el)[0],status=ranked('status:',Object.keys(design.statusGroups),st)[0];
 const all=[{key:'offense',target:src['off:physical']?'physical':'magic'},{key:'element_guard',target:ward},{key:'status_guard',target:status}];
 assert(all.every(p=>p.target&&src[jewelFamily(p.key,p.target)]?.length),node.id);
 return {all,sources:all.map(p=>src[jewelFamily(p.key,p.target)].sort((a,b)=>a.star-b.star)[0]),scores:[null,el[ward]??0,st[status]??0]};
}
const rates=g=>({hp:sum(g.party,m=>Math.max(0,m.hp))/sum(g.party,m=>maxHp(d,m)),mp:sum(g.party,m=>Math.max(0,m.mp))/sum(g.party,m=>maxMp(d,m))});
function visit(sample,node,seed,acc,slots,sel){
 const g=structuredClone(sample),plan=sel.all.slice(0,slots),stone=load.worldRoutes.stones.find(s=>s.region===(node.region??1));
 if(!g.worldJourney.stones.includes(stone.id))g.worldJourney.stones.push(stone.id);
 if(!g.worldJourney.seen.includes(node.key))g.worldJourney.seen.push(node.key);
 const packs=Number(process.env.PACKS??2);
 // Equal bounded synthetic inventory, independent of selected slots; all types
 // have a current actual source at or below the site's ★.
 for(const p of sel.all){const c=jewelPayment(node.rank,p.key,p.target);g.storage.materials[c.id]=(g.storage.materials[c.id]??0)+c.count*packs;}
 const initial={...g.storage.materials},startG=g.gold,startGear=g.storage.gear.length;
 const ctx=adventureContextV4(load,g,node.id);assert(ctx.materialEconomyA);
 const quote=quoteAdventureEffectsV4(g,ctx,plan),session=new GameSession({storage:new MemoryStorage()});session.startNew(g);
 startRun(load,session,{dungeonId:node.id,worldStoneId:stone.id,stoneId:'00',seed,adventureSelection:plan,adventureQuote:quote});
 assert.equal(session.run.adventurePaidV4.gold,quote.gold);assert.deepEqual(session.run.adventurePaidV4.materials,quote.materials);
 const c=emptyCost(),r={outcome:'incomplete',battles:0,wins:0,questions:0,correct:0,grossG:0,grossGear:0,grossMaterials:{},spentG:quote.gold,spent:{...quote.materials},effectMaps:[],slotBattles:{},slotEnemyActions:{},refreshes:0,budgetBlocked:0,bountyFights:0,bountyOffered:0,bossEntry:null,hp:1,mp:1,enemyActions:0,lastLevel:sample.party[0].lv};
 function addSpend(q){r.spentG+=q.gold;for(const [id,n]of Object.entries(q.materials))inc(r.spent,id,n);}
 for(let step=0;session.run&&step<node.battles*6+40;step++){
  flushPendingLoot(load,session);const run=session.run;if(!run)break;
  if(run.state==='cleared'){r.outcome='clear';r.lastLevel=session.game.party[0].lv;returnToTown(load,session);break;}
  if(run.state==='return_point'){continueRun(session);continue;}
  if(run.state==='bounty_choice'){r.bountyOffered++;chooseWorldBounty(load,session,'skip',run.bountyEncounter.instanceId);continue;}
  if(!run.battle){
   useInterBattleItems(load,session.game,'standard',c,maxHp);
   for(const [i,p]of plan.entries())if(!combatIncenseSlots(run)[ADVENTURE_SLOTS_V4[i]]){
    const pay=jewelPayment(node.rank,p.key,p.target);if((r.spent[pay.id]??0)>=pay.count*packs)continue;
    let q;try{q=quoteAdventureEffectsV4(session.game,adventureContextV4(load,session.game,node.id),[p]);}catch(e){if(/ゴールド|素材|宝珠/.test(e.message)){r.budgetBlocked++;continue;}throw e;}
    updateAdventureCombatV4(load,session,ADVENTURE_SLOTS_V4[i],p,q);addSpend(q);r.refreshes++;
   }
   startNextBattle(load,session);if(!session.run?.battle)continue;
  }
  const b=session.run.battle,active=combatIncenseSlots(session.run),buffs=b.incenseBuffs??{};
  assert.deepEqual(buffs,Object.fromEntries(Object.values(active).flatMap(adventureCombatBuffsV4)));
  r.effectMaps.push(buffs);for(const [i,p]of plan.entries())if(active[ADVENTURE_SLOTS_V4[i]])inc(r.slotBattles,p.key+':'+p.target);
  r.bountyFights+=Number(b.encounterKind==='bounty'||b.enemies.some(e=>e.bounty));
  if(!r.bossEntry&&b.enemies.some(e=>e.boss&&!e.bounty))r.bossEntry=rates(session.game);
  globalThis.__championObserver=(enemy,skill)=>{if(!skill)return;for(const [i,p]of plan.entries())if(active[ADVENTURE_SLOTS_V4[i]]){if(p.key==='element_guard'&&skill.element===p.target||p.key==='status_guard'&&(skill.ailments??[]).some(a=>design.statusGroups[p.target]?.includes(a.id)))inc(r.slotEnemyActions,p.key+':'+p.target);}};
  globalThis.__championMemo=true;let m;
  try{m=runBattle(load,session.game,b,seedFor(seed,r.battles),acc,'standard',{maxQuestions:240,priorityDiagnostic:{guardOnVisibleWarning:true}});}finally{globalThis.__championMemo=false;globalThis.__championObserver=null;}
  r.battles++;r.questions+=m.questions;r.correct+=m.correct;r.enemyActions+=m.enemyActions??0;r.hp=rates(session.game).hp;r.mp=rates(session.game).mp;r.lastLevel=session.game.party[0].lv;
  for(const k of Object.keys(c))if(k!=='itemCounts')c[k]+=m[k]??0;
  for(const [id,n]of Object.entries(m.itemCounts??{}))inc(c.itemCounts,id,n);
  if(m.outcome==='timeout'){r.outcome='timeout';break;}
  assert.deepEqual(session.run.adventurePaidV4.materials,r.spent);assert.equal(session.run.adventurePaidV4.gold,r.spentG);
  const settled=afterBattle(load,session);
  if(m.outcome!=='win'){r.outcome=m.outcome;break;}r.wins++;
  r.grossG+=settled.loot?.gold??0;r.grossGear+=settled.loot?.gear?.length??0;
  for(const {id,count}of settled.loot?.materials??[])inc(r.grossMaterials,id,count);
 }
 const end=session.game.storage.materials,kept={};for(const id of new Set([...Object.keys(initial),...Object.keys(end),...Object.keys(r.spent)])){const n=(end[id]??0)-(initial[id]??0)+(r.spent[id]??0);if(n)kept[id]=n;}
 return {...r,...c,budget:{gold:startG,jewels:initial,packs},paidJ:sum(Object.values(r.spent),x=>x),keptGear:session.game.storage.gear.length-startGear,netG:session.game.gold-startG,keptMaterials:kept,settled:!session.run};
}
const done=new Set(process.env.RESUME?readFileSync(process.env.RESUME,'utf8').split('\n').flatMap(l=>{try{const r=JSON.parse(l);return [[r.star,r.stage,r.site,r.seed,r.acc,r.slots].join('/')]}catch{return[]}}):[]);
for(const star of stars)for(const stage of stages){
 const lv=(star-1)*10+8,sample=setup(star,0,stage,lv);
 for(const node of nodes(star)){const sel=select(node);console.error(JSON.stringify({star,stage,lv,site:node.id,...sel,fixture:sample.party.map(m=>({job:m.job,equip:m.equip,weight:equipmentWeight(d,m),lv:m.lv,ap:m.ap,loadout:m.loadout})),items:sample.items,gold:sample.gold}));
  for(const acc of accs)for(let i=0;i<draws;i++){const seed=seedFor('jewel',salt,star,node.id,i);
   for(const slots of (process.env.SLOTS??'0,1,2,3').split(',').map(Number)){
    const row={star,stage,site:node.id,seed,acc,slots,lv,plan:sel.all.slice(0,slots),sources:sel.sources.slice(0,slots),authoredScore:sel.scores.slice(0,slots)};
    if(done.has([star,stage,node.id,seed,acc,slots].join('/')))continue;
    console.log(JSON.stringify({...row,...visit(sample,node,seed,acc,slots,sel)}));
   }
  }
 }
}

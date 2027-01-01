// Verification-only real-game expedition replays, NOT earned/natural progression.
// No engine parameters, outcomes or reward tables are overridden.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {appendFileSync,existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {maxHp,maxMp,gearDef,equipRecommended,canEquip,equipmentRequiredLevel} from '../../js/character.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill,capacity,usedCapacity} from '../../js/growth.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {mintFixedEquipmentBatch} from '../../js/fixed-equipment.js';
import {magicStoneCatalog as catalog,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {emptyMagicStoneState,validateMagicStoneLoadout} from '../../js/magic-stone-state.js';
import {assignPartyJobs,partyBuildFor} from '../phase-bf/party-comparison.mjs';
import {itemShopStock,buyItem} from '../../js/town.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,returnItems} from '../../js/dungeon.js';
import {worldDataForRun,worldEntries} from '../../js/world-journey.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {CARRY_PROFILES,profileSelection,carryStart,carryRemaining,carryAudit} from '../star13-readiness/carry-profiles.mjs';
import {validateCarrySelection,carrySummary} from '../../js/item-carry.js';
const carryCounts=(d,items)=>carrySummary(d,items).counts;
import {runBattle,seedFor,emptyCost,useInterBattleItems} from '../step2-simulation/replay-combat.mjs';

const ROOT=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:ROOT,encoding:'utf8'}).trim();
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const number=(v,min,max,integer=true)=>{
  const n=Number(v);
  assert((integer?Number.isSafeInteger(n):Number.isFinite(n))&&n>=min&&n<=max,'Invalid numeric option: '+v);
  return n;
};
export function options(args){
  const {values:v}=parseArgs({args,strict:true,options:{
    stars:{type:'string',default:'1,2,3,4,5,6,7,8,9,10,11,12'},site:{type:'string'},
    runs:{type:'string',default:'2'},seed:{type:'string',default:'20261231'},accuracy:{type:'string',default:'.8'},
    quality:{type:'string',default:'0'},stones:{type:'string',default:'standard'},supplies:{type:'string',default:'5,7,3'},
    'carry-profile':{type:'string'},items:{type:'string'},jobs:{type:'string'},profile:{type:'string',default:'standard'},
    bounty:{type:'string',default:'skip'},recovery:{type:'string',default:'native'},
    'max-questions':{type:'string',default:'400'},out:{type:'string'},resume:{type:'boolean',default:false}
  }});
  const stars=[...new Set(v.stars.split(',').map(s=>number(s,1,12)))].sort((a,b)=>a-b);
  const supplies=v.supplies.split(',').map(s=>number(s,0,99));assert.equal(supplies.length,3);
  const jobs=v.jobs?.split(',')??null;
  if(jobs)assert.equal(jobs.length,6);
  const items=v.items?JSON.parse(v.items):null;
  if(items){
    assert(items&&typeof items==='object'&&!Array.isArray(items));
    for(const n of Object.values(items))number(n,0,99);
  }
  const carryProfile=v['carry-profile']??null;
  if(carryProfile)assert(Object.hasOwn(CARRY_PROFILES,carryProfile)&&!items&&!args.some(x=>x==='--supplies'||x.startsWith('--supplies=')),'carry profile conflicts with explicit kit');
  assert(['standard','none'].includes(v.stones));
  assert(['skip','challenge'].includes(v.bounty));
  assert(['native','threshold','none'].includes(v.recovery));
  assert(['beginner','standard','advanced','completionist'].includes(v.profile));
  assert(v.out,'--out is required');
  return {stars,site:v.site??null,runs:number(v.runs,1,10000),seed:number(v.seed,0,2**32-1),
    accuracy:number(v.accuracy,0,1,false),quality:number(v.quality,0,3),stones:v.stones,
    supplies,items,carryProfile,jobs,profile:v.profile,bounty:v.bounty,recovery:v.recovery,
    maxQuestions:number(v['max-questions'],1,10000),out:v.out,resume:v.resume};
}
const prefs={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],
  thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],
  bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
function train(d,m){
  const p=prefs[m.job]??partyBuildFor(m.job)?.pref??['attack','heal','passive'];
  const priority=s=>s.isFinal?100:(p.includes(s.kind)?p.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
  const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
  for(let n=0;n<500;n++){
    const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}
    const upgrade=skills.find(s=>!upgradeSkillBlock(d,m,s));if(upgrade){upgradeSkill(d,m,upgrade.id);continue;}
    break;
  }
  const max=capacity(d,m),used=usedCapacity(d,m);
  assert(used.actions<=max.actions&&used.passives<=max.passives);
}
const stonesByJob={warrior:['atk_weapon_skill','atk_normal'],knight:['proc_taunt','support_shield'],
  thief:['proc_bleed','status_rate'],white_mage:['support_heal','support_mp'],
  bard:['support_buff','support_heal'],black_mage:['atk_magic','support_mp']};

export function supplyPlan(d,g,star,cfg){
  const stock=itemShopStock(d,g);
  const items=cfg.carryProfile?profileSelection(d,g,star,cfg.carryProfile,cfg.carryMode??'dungeon'):cfg.items??Object.fromEntries(['heal_hp','heal_mp','revive_pct'].map((effect,i)=>{
    const entry=stock.filter(x=>x.item.effect===effect&&x.item.shopRank<=star)
      .sort((a,b)=>b.item.value-a.item.value||a.price-b.price||a.item.id.localeCompare(b.item.id))[0];
    assert(entry,'No shop item for '+effect);
    return [entry.item.id,cfg.supplies[i]];
  }));
  // Fixed test budget; actual shop purchases and capacity constraints are used.
  // Clear the starter supplies so all comparisons have exactly the stated counts.
  validateCarrySelection(d,items,items);
  g.items={};
  const start=g.gold;
  for(const [id,n] of Object.entries(items))if(n){
    assert.equal(buyItem(d,g,id,n),n,'Requested supplies exceeded shop capacity/budget: '+id);
  }
  return {items:validateCarrySelection(d,g.items,items),cost:start-g.gold};
}
export function prepareFixture(d,star,cfg){
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
  if(cfg.jobs)assignPartyJobs(d,g,cfg.jobs);
  g.worldJourney.stones=d.worldRoutes.stones.map(s=>s.id);
  g.worldJourney.seen=d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank<=star).map(n=>n.key);
  // Isolated, synthetic money to fund finite stated supplies and departure; never
  // treat this balance, synthetic levels or synthetic unlocks as natural rewards.
  g.gold=10000000;
  const supplies=supplyPlan(d,g,star,cfg);
  for(const m of g.party){
    m.lv=star*10+(cfg.levelOffset??-5);m.ap=cfg.apBudget??250*star;if(!cfg.trainMember)train(d,m);
    m.equip={};m.equipmentLocks={};
    if(cfg.fixedGear){
      const entry=cfg.fixedGear.find(x=>x.job===m.job);assert(entry,'missing matched gear fixture');
      const slots=Object.keys(entry.gear), minted=mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,slots.map(slot=>({id:entry.gear[slot].id,quality:0})));
      m.equip=Object.fromEntries(slots.map((slot,i)=>[slot,minted[i]]));
    }else{
      g.storage.gear=mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,d.fixedEquipmentCatalog.atStar(star)
        .flatMap(row=>Array.from({length:row.category==='accessory'?2:1},()=>({id:row.id,quality:0}))));
      equipRecommended(d,g,m,{targetStar:star});
    }
    assert(m.equip.weapon,'Missing legal main weapon: '+star+'/'+m.job);
    // Keep exact Q0 equipment identities across quality variants.
    for(const [slot,item] of Object.entries(m.equip))if(item){
      item.quality=cfg.quality;
      const def=gearDef(d,item);
      assert(def.star>=star&&def.star<=(cfg.maxGearStar??star));assert(m.lv>=equipmentRequiredLevel(def,d));
      assert(canEquip(d,m,slot,item).ok);
    }
    assert(equipmentWeight(d,m).ok);
    if(cfg.trainMember)cfg.trainMember(d,m,star);
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  }
  g.storage.gear=[];
  const stones=emptyMagicStoneState();
  g.magicStoneV1=stones;
  if(['standard','sparse'].includes(cfg.stones))for(const m of g.party){
    const group=catalog.weaponGroup(gearDef(d,m.equip.weapon).kind);
    const firstRank=star<5?'low':star<9?'mid':'high';
    let room=magicStoneCapacity(m.lv);
    const effects=cfg.stones==='sparse'?({white_mage:['support_heal'],black_mage:['support_mp']}[m.job]??[]):(stonesByJob[m.job]??partyBuildFor(m.job)?.stones??['support_mp','support_buff']);
    for(const [slotIndex,effect] of effects.entries()){
      const def=catalog.effect(effect);assert(def);
      const item=catalog.item(['gem',def.group_specific?group:'all',effect,slotIndex===0?firstRank:'low'].join('_'));
      assert(item);if(cfg.stones==='sparse')assert(item.unlockStar<=star&&item.rank==='low');
      if(item.cost>room)continue;
      room-=item.cost;
      stones.instances.push({uid:'ms:'+stones.nextUid++,itemId:item.itemId,ownerMemberId:m.id,slotIndex});
    }
    validateMagicStoneLoadout(stones.instances.filter(x=>x.ownerMemberId===m.id),{level:m.lv,group});
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  }
  if(cfg.postBuild)cfg.postBuild(d,g,star);
  const uids=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(item=>item.uid));
  assert.equal(new Set(uids).size,uids.length);
  const kit=g.party.map(m=>({job:m.job,lv:m.lv,ap:m.ap,loadout:m.loadout,learned:m.learned,skillLevels:m.skillLevels,
    gear:Object.fromEntries(Object.entries(m.equip).filter(([,item])=>item).map(([k,item])=>[k,{id:item.id,quality:item.quality}])),
    stones:stones.instances.filter(x=>x.ownerMemberId===m.id).map(x=>x.itemId)}));
  return {game:g,kit,kitKey:hash(kit),supplies};
}
const itemDiff=(before,after)=>Object.fromEntries(Object.entries(before).flatMap(([id,n])=>n>(after[id]??0)?[[id,n-(after[id]??0)]]:[]));
const add=(o,k,v)=>o[k]=(o[k]??0)+v;
const vitals=(d,g)=>({hp:g.party.reduce((n,m)=>n+m.hp,0),mp:g.party.reduce((n,m)=>n+m.mp,0),
  health:g.party.reduce((n,m)=>n+maxHp(d,m),0),mana:g.party.reduce((n,m)=>n+maxMp(d,m),0),down:g.party.filter(m=>m.hp<=0).length});
const roles=['normal','strong','midboss','boss','bounty'];
function battleRole(d,b){
  const idx=Math.max(...b.enemies.map(e=>roles.indexOf(currentEncounterRole(d,e))),0);
  return b.encounterKind==='bounty'?'bounty':roles[idx];
}
function finite(v,label='row'){
  if(typeof v==='number'&&!Number.isFinite(v))throw Error('Nonfinite '+label);
  if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))finite(x,label+'.'+k);
}
export function expedition(d,node,fixture,cfg,trial){
  const seed=seedFor('night-expedition-v1',cfg.seed,node.id,trial),session=new GameSession({storage:new MemoryStorage(),now:()=>1700000000000});
  assert(session.startNew(structuredClone(fixture.game)));
  const beforeGold=session.game.gold, startLevels=session.game.party.map(m=>m.lv),startAp=session.game.party.map(m=>m.ap);
  const stone=d.worldRoutes.stones.find(s=>s.region===(node.region??1));
  assert(stone&&worldEntries(d,session.game,stone.id).some(n=>n.id===node.id),'Synthetic discovered fixture cannot enter '+node.id);
  startRun(d,session,{dungeonId:node.id,worldStoneId:stone.id,stoneId:'00',seed,quizState:{},itemCarrySelection:fixture.supplies.items});
  cfg.prepareRun?.(session.run);
  const carry=carryStart(d,session,fixture.supplies.items);let remaining=carryRemaining(d,session);
  const departure={fee:beforeGold-session.game.gold,enemyProfile:session.run.enemyProfileRevision,enemyBehavior:session.run.enemyBehaviorRevision,enemyBoss:session.run.enemyBossRevision};
  let outcome='unresolved',bounties=0,attempts=0,wiped=null,arrival=null,backpackGear=0,awardedXp=0,awardedAp=0,drawnGear=0;
  const battles=[],fieldUse={},battleUse={},fieldSkills={};
  for(let ticks=0;session.run&&ticks<400;ticks++){
    const run=session.run;
    if(run.state==='cleared'){
      arrival=vitals(d,session.game);backpackGear=run.backpack.gear.length;
      returnToTown(d,session);outcome='clear';break;
    }
    if(run.state==='bounty_choice'){
      bounties++;
      chooseWorldBounty(d,session,cfg.bounty,run.bountyEncounter.instanceId);continue;
    }
    if(run.state==='return_point'){continueRun(session);continue;}
    if(run.state==='loot'||run.pendingLoot?.length){flushPendingLoot(d,session);continue;}
    assert.equal(run.state,'ready');
    if(!run.battle&&battles.length&&cfg.recovery!=='none'){
      const oldItems={...session.game.items};
      if(cfg.recovery==='native'||cfg.recovery==='economy'){
        const recovering=autoRecover(d,session.game,{useItems:cfg.recovery==='native',maxSteps:60});
        for(const [id,n] of recovering.used.skills)add(fieldSkills,id,n);
        if(cfg.recovery==='economy')useInterBattleItems(d,session.game,'standard',emptyCost(),maxHp);
      }else useInterBattleItems(d,session.game,'standard',emptyCost(),maxHp);
      for(const [id,n] of Object.entries(itemDiff(oldItems,session.game.items)))add(fieldUse,id,n);
    }
    // Optional conservative withdrawal policy, separate from forced-clear trials.
    if(cfg.withdraw&&battles.length&&!run.battle&&returnItems(d,session.game,run).includes('return_feather')){
      const v=vitals(d,session.game);const inv=carryRemaining(d,session);
      const category=carryCounts(d,inv);
      if((v.down>=2&&category.revive===0)||(category.revive===0&&v.hp/v.health<.55)||(category.mp===0&&v.mp/v.mana<.22)){
        arrival=v;backpackGear=run.backpack.gear.length;remaining={...inv};if(--remaining.return_feather===0)delete remaining.return_feather;
        add(fieldUse,'return_feather',1);returnToTown(d,session,'return_feather');outcome='retreat';break;
      }
    }
    if(!run.battle)startNextBattle(d,session);
    if(session.run.state==='bounty_choice')continue;
    const b=session.run.battle,bd=worldDataForRun(d,session.run);
    assert(b,'Native run did not create battle');
    const tuning=cfg.enemyPreview?.(b,bd,node)??[];
    const role=battleRole(bd,b),battleSeed=seedFor(seed,'battle',attempts++);
    // Ordinary recommendation AI, not an optimal player. No fabricated
    // questions are written to learning records; learning reward factor is 1.
    let outgoing=0,incoming=0;
    const diagnostics=cfg.counterDiagnostics?{skills:{},statuses:{},policy:{}}:null;
    const carryBefore=carryRemaining(d,session),vitalsBefore=vitals(d,session.game);
    if(cfg.memo)assert(globalThis.__championObservationHook,'memo hook must be loaded');
    globalThis.__championMemo=!!cfg.memo;let r;
    try{r=runBattle(bd,session.game,b,battleSeed,cfg.accuracy,cfg.profile,{maxQuestions:cfg.maxQuestions,
      actionPolicy:cfg.actionPolicy?(args)=>cfg.actionPolicy(args,diagnostics):null,
      onAction:diagnostics?({skillId,blocked})=>{if(skillId&&!blocked)add(diagnostics.skills,skillId,1);}:null,
      onStatusEnter:diagnostics?({side,id})=>{if(side==='enemy')add(diagnostics.statuses,id,1);}:null,
      onHit:hit=>{if(hit.target?.side==='ally')incoming+=hit.damage??0;else if(hit.source?.side==='ally'&&hit.target?.side==='enemy')outgoing+=hit.damage??0;}});}finally{globalThis.__championMemo=false;}
    remaining=carryRemaining(d,session);
    const record={...(cfg.enemyPreview?{tuning}:{}),carryBefore,carryRemaining:remaining,vitalsBefore,floor:session.run.floor,battleIndex:session.run.battleIndex,role,
      encounter:b.encounterKind??null,enemies:b.enemies.map(e=>e.monsterId),incoming,outgoing,...r,...(diagnostics?{diagnostics}:{})};
    finite(record);
    battles.push(record);
    for(const [id,n] of Object.entries(r.itemCounts))add(battleUse,id,n);
    arrival=vitals(d,session.game);backpackGear=session.run.backpack.gear.length;
    if(r.outcome==='timeout'){outcome='timeout';break;}
    assert(session.save(),'Battle save failed');
    const settled=afterBattle(d,session);
    for(const grow of settled.growth??[]){awardedXp+=grow.xp??0;awardedAp+=grow.ap??0;}
    drawnGear+=settled.loot?.gear?.length??0;
    if(r.outcome!=='win'){outcome=r.outcome;wiped=settled.wiped??null;break;}
    assert.equal(settled.result,'win');
  }
  if(['clear','loss','retreat'].includes(outcome))assert.equal(session.run,null,'Completed run not settled');
  const used={...fieldUse};for(const [id,n] of Object.entries(battleUse))add(used,id,n);
  const carryResult=carryAudit(d,carry,remaining,used);
  const result={carry:carryResult,kind:'expedition',site:node.id,star:node.rank,trial,seed,kitKey:fixture.kitKey,
    outcome,departure,bounties,wiped,routeBattles:battles.length,won:battles.filter(x=>x.outcome==='win').length,
    questions:battles.reduce((n,x)=>n+x.questions,0),correct:battles.reduce((n,x)=>n+x.correct,0),
    rounds:battles.reduce((n,x)=>n+x.rounds,0),hpSpent:battles.reduce((n,x)=>n+x.hpSpent,0),
    mpSpent:battles.reduce((n,x)=>n+x.mpSpent,0),boardKnockouts:battles.reduce((n,x)=>n+x.knockouts,0),
    fieldUse,battleUse,fieldSkills,arrival,backpackGear,drawnGear,awardedXp,awardedAp,
    // Only settled town values qualify as retained rewards.
    goldDelta:session.run?null:session.game.gold-beforeGold,gearReturned:session.run?null:session.game.storage.gear.length,
    materialsReturned:session.run?null:session.game.storage.materials,
    startLevels,startAp,endLevels:session.game.party.map(m=>m.lv),endAp:session.game.party.map(m=>m.ap),battles};
  finite(result);
  return result;
}
export async function main(args){
  const cfg=options(args),d=await loadPublicGameData();
  assert(d.fixedEquipmentPublicRelease&&d.currentBattleOnly&&d.fixedEquipmentCatalog);
  const {out,resume,runs,stars,site,...fixed}=cfg;
  const baselineSHA=git('rev-parse','HEAD');
  // Engine/tree identity plus exact runner hash guards against accidental
  // old-data resume; newly added verification-only code can be uncommitted.
  const dirs=['data','game/js','game/verification/difficulty-design','game/verification/step2-simulation','game/verification/phase-bf','sim'];
  assert.equal(git('status','--porcelain','--',...dirs),'','Native engine/shared verification dependency modified');
  const provenance={baselineSHA,trees:Object.fromEntries(dirs.map(p=>[p,git('rev-parse','HEAD:'+p)])),
    runnerHash:createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).update(readFileSync(new URL('../star13-readiness/carry-profiles.mjs',import.meta.url))).digest('hex'),config:fixed};
  const cases=d.worldRoutes.nodes.filter(n=>!n.pending&&stars.includes(n.rank)&&(!site||n.id===site))
    .sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id));
  assert(cases.length,'No selected sites');
  const seen=new Map();
  if(existsSync(out)){
    assert(resume,'Refusing to overwrite existing output; use --resume or a new file');
    for(const line of readFileSync(out,'utf8').split('\n').filter(Boolean)){
      const row=JSON.parse(line);
      assert.deepEqual(row.provenance,provenance,'Different engine, runner, or conditions; cannot resume');
      const key=row.site+'/'+row.trial;
      assert(!seen.has(key),'Duplicate observation '+key);
      seen.set(key,row);
    }
  }
  for(const star of stars){
    const selected=cases.filter(n=>n.rank===star);if(!selected.length)continue;
    const fixture=prepareFixture(d,star,cfg);
    for(const node of selected)for(let i=0;i<runs;i++){
      const key=node.id+'/'+i;
      if(seen.has(key)){assert.equal(seen.get(key).kitKey,fixture.kitKey);continue;}
      const row=expedition(d,node,fixture,cfg,i);
      appendFileSync(out,JSON.stringify({...row,kit:fixture.kit,supplies:fixture.supplies,provenance})+'\n');
    }
    console.error('Finished ★'+star+' '+selected.length+' sites x '+runs+' trials');
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url))await main(process.argv.slice(2));

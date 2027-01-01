import assert from 'node:assert/strict';
import {readFileSync,appendFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {expedition,supplyPlan} from '../nightly-20261231/expeditions.mjs';
import {STAGES,ROUTE_PLANS,ARENA_PLANS as PRIOR_ARENAS,tuningFixture,tuneEnemy} from './step6-tuning.mjs';
import {mintFixedEquipmentBatch} from '../../js/fixed-equipment.js';
import {canEquip} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
const ARENA_PLANS={...PRIOR_ARENAS,W:[.72,.78],X:[.78,.72],Y:[.65,.80],Z:[.84,.72],AA:[.90,.66]};
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,INHERITANCE_GATE_VERSION,inheritanceCanChallenge,settleJobArenaVictory} from '../../js/arena-jobs.js';
import {CHAMPION_TIERS,CHAMPION_ARENA_VERSION,championCanChallenge,settleChampionVictory} from '../../js/arena-champions.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {initializeItemCarry,carrySummary} from '../../js/item-carry.js';
import {carryStart,carryRemaining,carryAudit} from './carry-profiles.mjs';
import {recoverTownParty} from '../../js/town-recovery.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {applyEnemyConcepts,activeEnemyConceptRevision} from '../../js/enemy-concepts.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {makeEnemy,createBattle,finishBattle} from '../../js/battle.js';
import {recordMonsterDefeats} from '../../js/monster-knowledge.js';
import {maxHp,maxMp} from '../../js/character.js';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';

assert(globalThis.__championObservationHook);
const d=await loadPublicGameData(),gear=JSON.parse(readFileSync(new URL('./step3-gear.json',import.meta.url)));
const focused=process.env.FOCUSED==='1';
const tactical=process.env.TACTICAL==='1',levelPlus=Number(process.env.LEVEL_PLUS??0);assert([0,5].includes(levelPlus));
const routeRecovery=process.env.ROUTE_RECOVERY??'native',routeCarry=process.env.ROUTE_CARRY??'standard';assert(['native','economy','threshold'].includes(routeRecovery));assert(['standard','mpHeavy','full','reviveHeavy','status'].includes(routeCarry));
const type=process.env.KIND??'route',stages=(process.env.STAGES??'standard,counter').split(','),plans=(process.env.PLANS??'base,A').split(','),trials=(process.env.TRIALS??'0,1,2').split(',').map(Number);
assert(['route','arena'].includes(type));assert(stages.every(x=>STAGES.includes(x)));
if(type==='route')assert(plans.every(p=>p==='base'),'live routes are already adjusted');
const ids=(process.env.SITES??(type==='route'?Object.keys(ROUTE_PLANS).join(','):[...JOB_ARENA_TIERS.slice(0,3),...CHAMPION_TIERS.slice(0,3)].map(t=>t.id).join(','))).split(',');
const out=process.env.OUT;assert(out&&!existsSync(out));
const shard=(process.env.SHARD??'0/1').split('/').map(Number);
const root=new URL('../../../',import.meta.url),git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
assert.equal(git('status','--porcelain','--','data','game/js'),'');
const provenance={commit:git('rev-parse','HEAD'),data:git('rev-parse','HEAD:data'),engine:git('rev-parse','HEAD:game/js'),accuracy:.8,seed:791233,focused,tactical,levelPlus,routeRecovery,routeCarry,hashes:Object.fromEntries(['step7-screen.mjs','step6-tuning.mjs','step5-tuning.mjs','counter-build.mjs','step3-gear.json','../nightly-20261231/expeditions.mjs','../step2-simulation/replay-combat.mjs'].map(p=>[p,createHash('sha256').update(readFileSync(new URL(p,import.meta.url))).digest('hex')]))};
// Optional sensitivity: legal 20-item mix and manual-like MP/guard decisions.
function arenaStrategy(f,cfg){
 const g=f.game,items={...f.supplies.items};
 const hp=Object.keys(items).find(id=>d.items.get(id).effect==='heal_hp'),mp=Object.keys(items).find(id=>d.items.get(id).effect==='heal_mp'),rev=Object.keys(items).find(id=>d.items.get(id).effect==='revive_pct');
 items[hp]=8;items[mp]=4;items[rev]=5;
 for(const id of Object.keys(items))if(d.items.get(id).effect==='inspect_weakness')delete items[id];
 assert.equal(carrySummary(d,items,'arena').total,20);
 f.supplies=supplyPlan(d,g,g.party[0].lv<=10?1:Math.ceil(g.party[0].lv/10),{...cfg,carryProfile:null,items});
 const base=cfg.actionPolicy;
 cfg.profile='advanced';
 cfg.actionPolicy=args=>{
  const {data,game,battle,options,action}=args;
  const ordinary=action.type==='attack'||action.type==='skill'&&['attack','status'].includes(data.skills.get(action.skillId)?.kind);
  if(ordinary&&game.party.every(m=>m.hp/maxHp(data,m)>.48)){
    const target=game.party.map((m,j)=>({m,j,ratio:m.mp/maxMp(data,m)})).filter(x=>['white_mage','black_mage','bard'].includes(x.m.job)&&x.ratio<.30).sort((a,b)=>a.ratio-b.ratio)[0];
    const ether=options.items.find(x=>!x.reason&&x.item.effect==='heal_mp');
    if(target&&ether)return {type:'item',itemId:ether.item.id,target:target.j};
  }
  return base?.(args)??null;
 };
}
// Ornea's signature is silence followed by a boosted dark hit. A targeted
// gear/medicine loadout mitigates the mechanic without changing enemy traits.
// Keep the existing counter skill/stone fixture, use normal damage estimation
// instead of unconditionally selecting low-power weak/status skills.
function focusedStrategy(f,stage){
 const {fixture,cfg}=f, g=fixture.game;
 const q=stage==='rich'?2:1;
 for(const m of g.party){
  const same=Object.entries(m.equip).find(([slot,item])=>slot.startsWith('accessory')&&item&&d.fixedEquipmentCatalog.get(item.id).series==='acc_status_seal');
  const slots=[[same?.[0]??'accessory2','acc_status_seal_s3']];
  if(['white_mage','black_mage','bard'].includes(m.job))slots.push(['cloak','cloak_status_hex_s3']);
  for(const [slot,id] of slots){
   const old=m.equip[slot],item=mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,[{id,quality:q}])[0];
   const legal=canEquip(d,m,slot,item);assert(legal.ok&&!legal.returned,JSON.stringify({job:m.job,slot,id,legal}));
   m.equip[slot]=item;
   f.changes.push({job:m.job,slot,from:old?.id,to:id,reason:'silence-resist'});
  }
  assert(equipmentWeight(d,m).ok);
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 }
 const prior=fixture.supplies.items;
 const get=effect=>Object.keys(prior).find(id=>d.items.get(id).effect===effect);
 const items={[get('heal_hp')]:6,[get('heal_mp')]:4,clarity_draught:5,[get('revive_pct')]:5};
 assert.equal(carrySummary(d,items,'arena').total,20);
 fixture.supplies=supplyPlan(d,g,3,{...cfg,carryProfile:null,items});
 cfg.profile='advanced';
 cfg.actionPolicy=({data,game,battle,options,action})=>{
  const ordinary=action.type==='attack'||action.type==='skill'&&['attack','status','fixed_damage'].includes(data.skills.get(action.skillId)?.kind);
  if(!ordinary||game.party.some(m=>m.hp/maxHp(data,m)<.36))return null;
  const caster=game.party.map((m,j)=>({m,j})).filter(x=>['white_mage','black_mage','bard'].includes(x.m.job));
  const silenced=caster.find(x=>battle.allies[x.j].statuses?.silence);
  const remedy=options.items.find(x=>!x.reason&&x.item.id==='clarity_draught');
  if(silenced&&remedy)return {type:'item',itemId:remedy.item.id,target:silenced.j};
  const low=caster.filter(x=>x.m.mp/maxMp(data,x.m)<.30).sort((a,b)=>a.m.mp/maxMp(data,a.m)-b.m.mp/maxMp(data,b.m))[0];
  const ether=options.items.find(x=>!x.reason&&x.item.effect==='heal_mp');
  if(low&&ether)return {type:'item',itemId:ether.item.id,target:low.j};
  return null;
 };
 // Fixture.kit is a report snapshot; update equipment after legal exchanges.
 for(const row of fixture.kit){
  const m=g.party.find(x=>x.job===row.job);
  row.gear=Object.fromEntries(Object.entries(m.equip).filter(([,item])=>item).map(([slot,item])=>[slot,{id:item.id,quality:item.quality}]));
 }
}
function arena(tier,champion,fixture,cfg,plan,trial){
 const g=structuredClone(fixture.game);
 // Give only the actual prerequisite clears, never the current tier's reward.
 const gate=champion?d.worldRoutes.nodes.find(n=>!n.pending&&n.rank===tier.rank&&(n.fixedBattles?n.fixedBattles[n.battles]?.boss:n.bossId)):d.worldRoutes.nodes.find(n=>n.id===tier.gateSiteId);
 assert(gate);g.cleared[gate.id]=1;
 if(!champion)for(const prev of JOB_ARENA_TIERS.slice(0,tier.rank-1)){(g.jobArenaClears??={})[prev.id]=1;g.unlockedJobs=[...new Set([...g.unlockedJobs,...prev.jobs])];}
 assert(champion?championCanChallenge(d,g,tier.id):inheritanceCanChallenge(g,tier.id));
 const session=new GameSession({storage:new MemoryStorage(),now:()=>1700000000000});assert(session.startNew(g));recoverTownParty(d,session.game);
 const horizonMpBudget=horizonAllowance(d,session.game),seed=seedFor('step5-arena',791233,tier.id,trial);
 session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,...(champion?{championArenaVersion:CHAMPION_ARENA_VERSION}:{jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION}),
 arenaTier:tier.id,label:tier.name,questionPool:['verification'],stoneId:'00',onHitStackingGeneration:activeOnHitStacking(d),...(horizonMpBudget&&{horizonMpBudget})},(run,game)=>{
  if(game.fixedEquipmentSchema)run.fixedEquipmentSchema=game.fixedEquipmentSchema;
  pinEnemyActionCounts(d,run);run.enemyConceptRevision=activeEnemyConceptRevision(d);
  initializeItemCarry(d,game,run,fixture.supplies.items,'arena');
 });
 const carry=carryStart(d,session,fixture.supplies.items,'arena'),run=session.run;
 const enemy=makeEnemy(enemyActionDataForRun(d,run),tier.enemyId,{lv:tier.recommendedLevel,boss:true});applyEnemyConcepts(run,[enemy]);
 const tuning=plan==='base'?[]:[tuneEnemy(enemy,ARENA_PLANS[plan])];
 const b=createBattle(d,session.game,{enemies:[enemy],seed,canFlee:true,healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,horizonMpBudget:run.horizonMpBudget??null,expeditionStoneSnapshot:run.expeditionStoneSnapshot??null});
 session.setBattle(b);const battle=session.run.battle;let result;globalThis.__championMemo=true;
 try{result=runBattle(d,session.game,battle,seed,cfg.accuracy,cfg.profile,{maxQuestions:300,actionPolicy:cfg.actionPolicy});}finally{globalThis.__championMemo=false;}
 const carryResult=carryAudit(d,carry,carryRemaining(d,session),result.itemCounts);
 const originalStock=run.snapshot.items;
 if(result.outcome==='win'){
  session.endBattle((game,run)=>{finishBattle(d,game,run.battle);recordMonsterDefeats(game,run.battle.enemies,{won:true});});
  if(champion)settleChampionVictory(d,session);else session.leaveDungeon((game,r)=>{settleJobArenaVictory(d,game,r);recoverTownParty(d,game);});
  assert.deepEqual(session.game.items,carryResult.remaining);
 }else if(result.outcome==='loss'){
  session.rollbackRun(game=>recoverTownParty(d,game));assert.deepEqual(session.game.items,originalStock);
 }
 return {...result,kind:'arena',site:tier.id,star:tier.rank,trial,seed,tuning,carry:carryResult,enemy:{id:enemy.monsterId,hp:enemy.maxHp,str:enemy.str,mag:enemy.mag,actions:enemy.actionCount},arenaType:champion?'champion':'job'};
}
const cases=ids.flatMap(id=>stages.flatMap(stage=>plans.flatMap(plan=>trials.map(trial=>({id,stage,plan,trial}))))).filter(c=>!(process.env.SKIP_STANDARD_BASE==='1'&&c.stage==='standard'&&c.plan==='base')).filter((_,i)=>i%shard[1]===shard[0]);
const fixtures=new Map();
for(const {id,stage,plan,trial} of cases){
 let node,opts,tier,champion;
 if(type==='route'){node=d.worldRoutes.nodes.find(n=>n.id===id);assert(node);opts={};}
 else{champion=id.startsWith('champion_');tier=(champion?CHAMPION_TIERS:JOB_ARENA_TIERS).find(t=>t.id===id);assert(tier);node={rank:tier.rank,id:tier.id};opts={arena:true,level:tier.recommendedLevel+levelPlus,targetId:tier.enemyId};}
 const k=id+'/'+stage;
 if(!fixtures.has(k)){const f=tuningFixture(d,node,stage,gear,opts);if(tactical&&type==='arena')arenaStrategy(f.fixture,f.cfg);if(focused&&id==='champion_arena_3'&&['counter','rich'].includes(stage))focusedStrategy(f,stage);if(type==='route'){f.cfg.recovery=routeRecovery;if(routeCarry!=='standard')f.fixture.supplies=supplyPlan(d,f.fixture.game,node.rank,{...f.cfg,carryProfile:routeCarry});}fixtures.set(k,f);}
 const {fixture,cfg,changes,stones}=fixtures.get(k);
 const r=type==='route'?expedition(d,node,fixture,cfg,trial):arena(tier,champion,fixture,cfg,plan,trial);
 appendFileSync(out,JSON.stringify({...r,stage,plan,tactical,focused,levelPlus,routeRecovery,routeCarry,changes,stones,kit:fixture.kit,provenance})+'\n');
 console.log([id,stage,plan,trial,r.outcome,r.questions,r.carry.remainingTotal].join(' '));
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withFirepower } from '../enemy-firepower/candidate.mjs';
import { activeEnemyConceptRevision,applyEnemyConcepts } from '../../js/enemy-concepts.js';
import { pinEnemyActionCounts,enemyActionDataForRun } from '../../js/enemy-action-order.js';
import { goldJobUnlockActive } from '../../js/temple.js';
import { arenaJobsActive,JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,arenaCanChallenge,arenaCleared,grantArenaJobs } from '../../js/arena-jobs.js';
import { assertExpeditionWeight } from '../../js/equipment-weight.js';
import { createBattle,finishBattle,makeEnemy } from '../../js/battle.js';
import { gearDef,maxHp,maxMp } from '../../js/character.js';
import { recoverTownParty } from '../../js/town-recovery.js';
import { recordMonsterDefeats } from '../../js/monster-knowledge.js';
import { activeOnHitStacking } from '../../js/on-hit-status.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { arenaReviewWords } from '../../js/study.js';
import { runBattle,seedFor } from '../difficulty-step5/replay-combat.mjs';

export const arms=['current','pre-concepts','hp','mp','mnd','combo','equipment','enhance','affix','alchemy','gear-drop','materials'];
export function studyData(input,arm) {
 assert(arms.includes(arm));
 assert(arenaJobsActive(input)&&!goldJobUnlockActive(input),'public arena progression must disable the old job purchase');
 assert(input.balance.loot_refresh?.active===true,'drop-only workshop requires public loot');
 assert.equal(activeEnemyConceptRevision(input),1,'baseline must include the approved concepts');
 const dungeonOverlay=process.env.EQ_CAMPAIGN_DUNGEON_OVERLAY;
 if(dungeonOverlay)input=withFirepower(input,JSON.parse(readFileSync(dungeonOverlay,'utf8'))).data;
 const data={...input,balance:{...input.balance,player:{...input.balance.player}}};
 // Optional replay overlay for the released firepower comparison only.
 // Ratios are never silently added to a normal campaign.
 const overlay=process.env.EQ_CAMPAIGN_MASTER_OVERLAY;
 if(overlay){
   const rows=JSON.parse(readFileSync(overlay,'utf8'));
   data.monsters=new Map(input.monsters);
   for(const row of rows){
     const m=data.monsters.get(row.id);
     assert(m?.arenaOnly&&Object.keys(row).every(k=>['id','str','mag'].includes(k)));
     const fixedStats={...m.fixedStats};
     for(const k of ['str','mag'])if(row[k]!=null){assert(Number.isInteger(row[k])&&row[k]>0);fixedStats[k]=row[k];}
     data.monsters.set(row.id,{...m,fixedStats});
   }
 }
 if(arm==='pre-concepts'){
   const old=JSON.parse(readFileSync(process.env.EQ683_PRE_BALANCE,'utf8').replace(/^\uFEFF/,''));
   data.balance.enemy_action_counts=old.enemy_action_counts??{};
   data.balance.enemy_concept_revision=old.enemy_concept_revision??0;
 }
 if(arm==='hp'||arm==='combo')data.balance.player.hp='('+data.balance.player.hp+') * 1.12';
 if(arm==='mp'||arm==='combo'){
   data.skills=new Map([...data.skills].map(([id,s])=>[id,s.mp>0&&!s.isFinal?{...s,mp:s.mp*.85}:s]));
 }
 if(arm==='mnd'||arm==='combo'){
   const h=data.combatRulebook.healing;
   data.combatRulebook={...data.combatRulebook,healing:{...h,base:h.base*1.12,gradeBase:h.gradeBase*1.12,gradePerLevel:h.gradePerLevel*1.12}};
 }
  if(arm==='equipment'){
   // Strengthen only the public type-level equipment contribution, not jobs or loot.
   data.weaponTypes=new Map([...data.weaponTypes].map(([id,w])=>[id,{...w,powerMul:w.powerMul*1.08}]));
   const w=data.combatRulebook.weaponBalance, scale=m=>new Map([...m].map(([id,t])=>[id,{...t,power:t.power*1.08,spell:t.spell*1.08}]));
   data.combatRulebook={...data.combatRulebook,weaponBalance:{...w,types:scale(w.types),baseTypes:scale(w.baseTypes)}};
   data.equipmentTiers=new Map([...data.equipmentTiers].map(([star,t])=>[star,{...t,armorBase:t.armorBase*1.08}]));
   // Affected rules include staged weapon power and individual armor by design only where they consume these bases.
   const armor=data.armorEquipment;
   if(armor?.definitions)data.armorEquipment={...armor,definitions:new Map([...armor.definitions].map(([id,d])=>[id,d.armorBaseStatsV1?{...d,armorBaseStatsV1:Object.fromEntries(Object.entries(d.armorBaseStatsV1).map(([k,v])=>[k,/^(def|res)$/i.test(k)?v*1.08:v]))}:d]))};
 }
 if(arm==='enhance'){
   const loot=data.balance.loot_refresh;
   data.balance.loot_refresh={...loot,rarityFirst:{...loot.rarityFirst,enhanceGapPerLevel:.10}};
   data.balance.enhance_value_per_level=.15;
 }
 if(arm==='affix'){
   const affix=data.affixV2;
   data.affixV2={...affix,registry:new Map([...affix.registry].map(([id,x])=>[id,/^(STATUS_RES|ALL_STATUS_RES)(:|$)/.test(id)&&x.common?{...x,min:x.min*1.25,max:x.max*1.25}:x]))};
 }
 if(arm==='alchemy'){
   const affected=new Set(['resist_status_all','resist_elem_all','alchemy_buff','alchemy_debuff']);
   data.alchemyRecipes=data.alchemyRecipes.map(r=>r.alchemyV2&&affected.has(data.items.get(r.result)?.effect)?{...r,gold:Math.max(1,Math.round(Number(r.gold)*.8))}:r);
 }
 if(arm==='gear-drop'){
   const loot=data.balance.loot_refresh;
   data.balance.loot_refresh={...loot,rarityFirst:{...loot.rarityFirst,normalBattleWeights:[20,45,35]}};
 }
 if(arm==='materials')data.dropRefreshMaterialCounts={...data.dropRefreshMaterialCounts,normal:data.dropRefreshMaterialCounts.normal+1,strong:data.dropRefreshMaterialCounts.strong+1};
 return data;
}
export function arenaSample(data,session,campaign,{lex,studyStore,profile,rate,seed}) {
 if(profile==='beginner'||session.run||!studyStore)return;
 const g=session.game;
 const tier=JOB_ARENA_TIERS.find(t=>!arenaCleared(g,t.id)&&arenaCanChallenge(g,t.id));
 if(!tier)return;
 const records=campaign.eq683.arena;
 const prev=records.filter(x=>x.tier===tier.rank);
 const lv=Math.min(...g.party.map(m=>m.lv));
 // Not a game gate. Model a cautious town detour using actual earned state, a
 // first attempt after a few expeditions, then at most two level-gated retries.
 const completedStar=Math.max(1,...Object.keys(campaign.byStar??{}).map(Number));
 if(campaign.battles<Math.max(10,(tier.rank-1)*32)||prev.length>=3||
   (prev.length&&lv<prev.at(-1).lv+2)||
   (tier.rank>1&&completedStar<tier.rank))return;
 const pool=arenaReviewWords(lex,studyStore).map(w=>w.id);
 if(!pool.length)return;
 assertExpeditionWeight(data,g,session.run);
 recoverTownParty(data,g);
 const beforeGear=process.env.EQ_ARENA_GEAR_TRACE==='1'?g.party.map(m=>Object.fromEntries(Object.entries(m.equip??{}).filter(([,x])=>x).map(([k,x])=>[k,{id:x.id,star:gearDef(data,x).star,rarity:x.rarity,enh:x.enh}]))):null;
 const before=[g.gold,Object.values(g.items).reduce((s,n)=>s+n,0),g.party.reduce((s,m)=>s+m.ap,0)];
 const entropy=seedFor('eq683-arena',seed,tier.rank,prev.length);
 const horizonMpBudget=horizonAllowance(data,g);
 session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,
  arenaTier:tier.id,label:tier.name,questionPool:pool,stoneId:lex.wordsById.get(pool[0]).stoneId,
  onHitStackingGeneration:activeOnHitStacking(data),...(horizonMpBudget&&{horizonMpBudget})},run=>{
   pinEnemyActionCounts(data,run);run.enemyConceptRevision=activeEnemyConceptRevision(data);
 });
 const run=session.run;
 const enemies=[makeEnemy(enemyActionDataForRun(data,run),tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
 applyEnemyConcepts(run,enemies);
 session.setBattle(createBattle(data,session.game,{enemies,seed:entropy,canFlee:true,
   healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,
   horizonMpBudget:run.horizonMpBudget??null}));
 const b=session.run.battle;
 const outcome=runBattle(data,session.game,b,entropy,rate,profile,{maxQuestions:200});
 let unlocked=[];
 if(outcome.outcome==='win'){
   session.endBattle((game,r)=>{finishBattle(data,game,r.battle);recordMonsterDefeats(game,r.battle.enemies);});
   session.leaveDungeon(game=>{unlocked=grantArenaJobs(data,game,tier.id);recoverTownParty(data,game);});
 }else session.rollbackRun(game=>recoverTownParty(data,game));
 assert(!session.run);
 assert.deepEqual([session.game.gold,session.game.party.reduce((s,m)=>s+m.ap,0)],[before[0],before[2]],'arena does not give AP/G');
 if(outcome.outcome!=='win')assert.equal(Object.values(session.game.items).reduce((s,n)=>s+n,0),before[1],'loss must roll back items');
 records.push({tier:tier.rank,battle:campaign.battles,trip:campaign.trips,lv,pool:pool.length,
  outcome:outcome.outcome,questions:outcome.questions,rounds:outcome.rounds,itemsUsed:outcome.itemsUsed,
  enemyActions:outcome.enemyActions,...(beforeGear&&{gear:beforeGear,attackStats:{str:enemies[0].str,mag:enemies[0].mag}}),hpSpent:outcome.hpSpent,mpSpent:outcome.mpSpent,newJobs:unlocked.length});
}
export function snapshot(data,g){
 const equipped=g.party.flatMap(m=>Object.values(m.equip??{}).filter(Boolean));
 const resistance=equipped.flatMap(x=>Object.entries(x.affixes??{}).filter(([id])=>/^(STATUS_RES|ALL_STATUS_RES)(:|$)/.test(id)).map(([,v])=>v));
 return {enhancedGear:equipped.filter(x=>(x.enh??0)>0).length,statusAffixRows:resistance.length,statusAffixRaw:resistance.reduce((a,b)=>a+b,0),gold:g.gold,ap:g.party.map(m=>m.ap),lv:g.party.map(m=>m.lv),jobs:g.party.map(m=>m.job),
   learned:g.party.map(m=>m.learned.length),unlocked:(g.unlockedJobs??[]).length,
   hpMax:g.party.map(m=>maxHp(data,m)),mpMax:g.party.map(m=>maxMp(data,m)),
   materials:{...g.storage.materials},items:{...g.items}};
}

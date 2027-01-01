// Verification only. Actual public encounter generation and battle resolver.
import assert from 'node:assert/strict';
import {appendFileSync,readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {prepareFixture,expedition} from '../nightly-20261231/expeditions.mjs';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../../js/dungeon.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {applyEnemyTacticsForRun} from '../../js/enemy-tactics-rollout.js';
import {applyEnemyBehaviors} from '../../js/enemy-redesign-runtime.js';
import {makeEncounter,makeWorldBountyOffer} from '../../js/encounter.js';
import {applyLevelRelativePlaytestBalance,applyLevelRelativeFieldPlaytestBalance} from '../../js/level-relative-playtest-balance.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {makeArenaEnemies,pinArenaPlaytestBalance} from '../../js/arena-playtest-enemies.js';
import {CHAMPION_TIERS,CHAMPION_ARENA_VERSION,championCanChallenge,settleChampionVictory} from '../../js/arena-champions.js';
import {JOB_ARENA_VERSION} from '../../js/arena-jobs.js';
import {activeEnemyConceptRevision} from '../../js/enemy-concepts.js';
import {createBattle,finishBattle} from '../../js/battle.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {magicStoneCatalog as catalog,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {magicStoneRecipeUnlockStar} from '../../js/magic-stone-unlocks.js';
import {validateMagicStoneLoadout,expeditionMagicStoneSnapshot} from '../../js/magic-stone-state.js';
import {gearDef,maxHp,maxMp,canEquip} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {trainCounter,actionCounter,replaceGear,chooseStone} from '../star13-readiness/counter-build.mjs';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {initializeItemCarry} from '../../js/item-carry.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {carryStart,carryRemaining,carryAudit} from '../star13-readiness/carry-profiles.mjs';
import {recordMonsterDefeats} from '../../js/monster-knowledge.js';
const d=await loadPublicGameData();
const stars=(process.env.STARS??'7,8,9').split(',').map(Number), trials=(process.env.TRIALS??'0').split(',').map(Number), stages=(process.env.STAGES??'standard').split(',');
// Verification-only pin: compare an existing departure revision on the same engine.
const pinRevision=run=>{if(process.env.PIN_BALANCE!==undefined){const revision=Number(process.env.PIN_BALANCE);assert(Number.isInteger(revision)&&revision>=1&&revision<=4);run.levelRelativePlaytestRevision=revision;}return run;};
const kind=process.env.KIND??'single', shard=(process.env.SHARD??'0/1').split('/').map(Number), out=process.env.OUT;
assert(out); const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(), hash=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
const rules=process.env.RULES?JSON.parse(readFileSync(process.env.RULES)):{};
const label=process.env.LABEL??'baseline';const sites=d.worldRoutes.nodes.filter(n=>stars.includes(n.rank)&&!n.pending);
const roleOrder=['normal','strong','midboss','boss','bounty'];
const ranked=(es,bd=d)=>es.map(e=>({e,role:currentEncounterRole(bd,e)})).sort((a,b)=>roleOrder.indexOf(b.role)-roleOrder.indexOf(a.role)||b.e.lv-a.e.lv);
const runFor=(node,floor)=>{const r={...activeWorldEnemyCombatRules(d),dungeonId:node.id,floor};pinEnemyStatPreview(d,r);pinEnemyActionCounts(d,r);return pinRevision(r);};
function generate(node,row,pattern,bounty){
 const run=runFor(node,row.floor),bd=enemyActionDataForRun(encounterStatsForRun(d,run),run);
 let enemies;
 if(bounty){const {option,size,escorts,key}=bounty;const tmp={...bd,worldEnemyRedesign:{...bd.worldEnemyRedesign,bountyEscorts:{[key]:[[escorts,1]]}}};enemies=makeWorldBountyOffer(tmp,node.id,row,{...option,escortCounts:{[size]:1}},undefined,()=>0).enemies;}
 else{const actual=pattern?{...row,worldEncounter:{...row.worldEncounter,formation:{...row.worldEncounter.formation,counts:{[pattern.count]:1},patterns:[{...pattern,weight:1}]}}}:row;enemies=makeEncounter(bd,node.id,row.floor,()=>0,{rowOverride:actual});}
 applyEnemyTacticsForRun(run,enemies);applyEnemyBehaviors(run,enemies,node.rank);if(bounty)applyLevelRelativePlaytestBalance(run,enemies);else if(row.worldFixedEncounter)applyLevelRelativeFieldPlaytestBalance(run,enemies);applyScopedBossBasicAttacks(run,enemies);
 return {enemies,bd,run};
}
function enemyId(e){return {id:e.monsterId,lv:e.lv,hp:e.maxHp,str:e.str,mag:e.mag,def:e.def,res:e.res,spd:e.spd,mp:e.maxMp,actions:e.actionCount,boss:e.boss,bounty:e.bounty??false};}
function casesFor(node){const cases=[],seen=new Map();const rows=d.dungeonFloors.filter(x=>x.dungeonId===node.id);for(const row of rows){
 const patterns=row.worldFixedEncounter?[null]:(row.worldEncounter?.formation?.patterns??[]).filter(p=>p.weight>0&&row.worldEncounter.formation.counts[p.count]>0);
 for(const pattern of patterns){const x=generate(node,row,pattern,null);const primary=ranked(x.enemies,x.bd)[0];const key=JSON.stringify(x.enemies.map(e=>[enemyId(e),e.skillProfile,e.passives,e.redesignBossPlacement,e.redesignIndividual]));
 if(seen.has(key)){seen.get(key).slots.push({floor:row.floor,pattern:pattern?.id??'fixed'});continue;}
 const c={id:node.id+':'+row.floor+':'+(pattern?.id??'fixed'),site:node.id,star:node.rank,floor:row.floor,slots:[{floor:row.floor,pattern:pattern?.id??'fixed'}],role:primary.role,level:primary.e.lv,target:primary.e.monsterId,enemies:x.enemies,node,bd:x.bd};seen.set(key,c);cases.push(c);}
 for(const option of node.bounties??[]){if(!option.floors.includes(row.floor))continue;for(const size of Object.keys(option.escortCounts)){if(!option.escortCounts[size])continue;const key=[node.key,option.id,row.floor,'all',size].join('|');const list=d.worldEnemyRedesign.bountyEscorts[key]??[];for(const [i,[escorts,w]] of list.entries()){if(!w)continue;const x=generate(node,row,null,{option,size,escorts,key});const primary=ranked(x.enemies,x.bd)[0];const k=JSON.stringify(x.enemies.map(e=>[enemyId(e),e.skillProfile,e.passives,e.redesignBossPlacement,e.redesignIndividual]));if(seen.has(k)){seen.get(k).slots.push({floor:row.floor,bounty:option.id,size,escort:i});continue;}
 const c={id:node.id+':'+row.floor+':b:'+option.id+':'+size+':'+i,site:node.id,star:node.rank,floor:row.floor,slots:[{floor:row.floor,bounty:option.id,size,escort:i}],role:'bounty',level:primary.e.lv,target:primary.e.monsterId,enemies:x.enemies,node,bd:x.bd};seen.set(k,c);cases.push(c);}}}}
 return cases;}
const single=sites.flatMap(casesFor);const arena=CHAMPION_TIERS.filter(t=>stars.includes(t.rank)).map(t=>{const run={challenge:'arena',arenaTier:t.id,enemyConceptRevision:activeEnemyConceptRevision(d)};pinEnemyActionCounts(d,run);pinArenaPlaytestBalance(d,run);pinRevision(run);return {id:t.id,site:t.id,star:t.rank,role:'arena',level:t.recommendedLevel,target:t.enemyId,enemies:makeArenaEnemies(d,run,t),tier:t,node:{id:t.id,rank:t.rank},bd:d,slots:[{arena:t.id}]}});
const manifest=[...single,...arena].map(({id,site,star,role,level,target,enemies,slots})=>({id,site,star,role,level,target,enemies:enemies.map(enemyId),slots}));
if(kind==='manifest'){for(const c of manifest)appendFileSync(out,JSON.stringify(c)+'\n');process.exit(0);}
const gear=new Map(),fixtures=new Map();
const base=(star,jobs=null)=>{const key=star+':'+jobs;if(!gear.has(key)){const f=prepareFixture(d,star,{quality:0,levelOffset:0,apBudget:250*star,stones:'none',carryProfile:'standard',jobs});gear.set(key,f.kit);}return gear.get(key);};
function legalStoneFill(data,g,m,star){
 const group=catalog.weaponGroup(gearDef(data,m.equip.weapon).kind),s=g.magicStoneV1;let used=s.instances.filter(x=>x.ownerMemberId===m.id),room=magicStoneCapacity(m.lv)-used.reduce((n,x)=>n+catalog.item(x.itemId).cost,0);
 const effects=m.job==='white_mage'?['support_heal','support_mp']:m.job==='knight'?['support_shield','support_mp']:m.job==='bard'?['support_buff','support_mp']:m.job==='black_mage'?['atk_magic','support_mp']:['atk_weapon_skill','atk_normal'];
 for(const effect of effects){const choices=catalog.listItems().filter(i=>i.effectId===effect||i.itemId.includes('_'+effect+'_')).filter(i=>(i.group===group||i.group==='all')&&i.cost<=room&&!used.some(x=>x.itemId===i.itemId)&&magicStoneRecipeUnlockStar(data.magicStoneRecipesV1.get(i.itemId))<=star).sort((a,b)=>b.cost-a.cost||a.itemId.localeCompare(b.itemId));const i=choices[0];if(!i||used.length>=5)continue;const row={uid:'ms:'+s.nextUid++,itemId:i.itemId,ownerMemberId:m.id,slotIndex:used.length};s.instances.push(row);used.push(row);room-=i.cost;}
 validateMagicStoneLoadout(used,{level:m.lv,group});m.hp=maxHp(data,m);m.mp=maxMp(data,m);
}
function setup(c,stage,route=false){const offset=stage==='minus2'?-2:stage==='plus2'?2:stage==='plus4'?4:0,quality=stage==='q1'||stage==='counter'?1:stage==='q2'||stage==='rich'?2:0;
 const counter=['counter','rich','tactics'].includes(stage),stone=['counter','rich','partial','stones'].includes(stage),rich=['rich','stones'].includes(stage),jobs=stage==='physical'?['warrior','monk','samurai','hunter','knight','white_mage']:stage==='magic'?['black_mage','elementalist','sage','astrologer','knight','white_mage']:null;
 const level=Math.min(120,Math.max(1,c.level+offset)),key=[c.star,c.level,stage,c.role==='arena',counter||stone?c.target:'',route].join('/');if(fixtures.has(key))return fixtures.get(key);
 const target=d.monsters.get(c.target), mode={weak:counter,status:counter,upper:false,lower:false,future:false},changes=[],stones=[];
 const cfg={fixedGear:base(c.star,jobs),quality,levelOffset:level-c.star*10,apBudget:25*c.level,stones:'none',carryProfile:'standard',carryMode:c.role==='arena'?'arena':'dungeon',memo:true,accuracy:.8,seed:791233,profile:'standard',bounty:'skip',recovery:'native',withdraw:false,maxQuestions:400,jobs};
 if(counter)cfg.trainMember=(data,m)=>trainCounter(data,m,target,mode);
 cfg.postBuild=(data,g)=>{for(const m of g.party){if(counter)replaceGear(data,g,m,c.star,target,mode,changes);if(stone)chooseStone(data,g,m,c.star,c.node,target,{...mode,one:stage==='partial'},stones);if(rich)legalStoneFill(data,g,m,c.star);assert(equipmentWeight(data,m).ok);for(const [slot,item] of Object.entries(m.equip))if(item)assert(canEquip(data,m,slot,item).ok);m.hp=maxHp(data,m);m.mp=maxMp(data,m);}if(jobs)g.jobArenaClears=Object.fromEntries([1,2,3,4,5].map(n=>['job_arena_'+n,1]));};
 if(counter)cfg.actionPolicy=actionCounter(mode,c.target);
 const f={fixture:prepareFixture(d,c.star,cfg),cfg,changes,stones};fixtures.set(key,f);return f;}
function scaled(c,enemies){const r=rules[c.site]??{};return enemies.flatMap(e=>{const p=r[e.monsterId];if(!p||e.rare)return [];const [hp,atk,actions]=p,old=enemyId(e);e.hp=e.maxHp=Math.max(1,Math.round(e.maxHp*hp));e.str=Math.max(1,Math.round(e.str*atk));e.mag=Math.max(1,Math.round(e.mag*atk));if(e.baseStats)Object.assign(e.baseStats,{hp:e.maxHp,str:e.str,mag:e.mag});if(actions!=null)e.actionCount=actions;return [{before:old,after:enemyId(e),rule:p}];});}
function battle(c,stage,trial){const {fixture,cfg}=setup(c,stage),g=structuredClone(fixture.game),seed=seedFor('high-level-relative',791233,c.id,trial);
 let enemies=structuredClone(c.enemies),tuning=scaled(c,enemies),carry,session;
 if(c.tier){const gate=d.worldRoutes.nodes.find(n=>!n.pending&&n.rank===c.star&&(n.fixedBattles?n.fixedBattles[n.battles]?.boss:n.bossId));assert(gate);g.cleared[gate.id]=1;assert(championCanChallenge(d,g,c.site));session=new GameSession({storage:new MemoryStorage(),now:()=>1700000000000});assert(session.startNew(g));recoverTownParty(d,session.game);session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,championArenaVersion:CHAMPION_ARENA_VERSION,arenaTier:c.site,label:c.tier.name,questionPool:['verification'],stoneId:'00',onHitStackingGeneration:activeOnHitStacking(d),horizonMpBudget:horizonAllowance(d,g)},(run,game)=>{run.fixedEquipmentSchema=game.fixedEquipmentSchema;pinEnemyActionCounts(d,run);run.enemyConceptRevision=activeEnemyConceptRevision(d);pinArenaPlaytestBalance(d,run);pinRevision(run);initializeItemCarry(d,game,run,fixture.supplies.items,'arena');});carry=carryStart(d,session,fixture.supplies.items,'arena');}
 const game=session?.game??g;const snapshot=session?.run.expeditionStoneSnapshot??expeditionMagicStoneSnapshot(game);const b=createBattle(c.bd,game,{enemies,seed,firstBattle:!c.tier,canFlee:!!c.tier,horizonMpBudget:horizonAllowance(d,game),onHitStackingGeneration:activeOnHitStacking(d),expeditionStoneSnapshot:snapshot});assert.equal(Boolean(b.magicStoneLoadouts),snapshot.members.some(row=>row.stones?.length),'stone loadout must enter battle');if(session)session.setBattle(b);let r;
 globalThis.__championMemo=!!globalThis.__championObservationHook;try{r=runBattle(c.bd,game,session?.run.battle??b,seed,.8,cfg.profile,{maxQuestions:400,actionPolicy:cfg.actionPolicy});}finally{globalThis.__championMemo=false;}
 if(session){const audit=carryAudit(d,carry,carryRemaining(d,session),r.itemCounts);if(r.outcome==='win'){session.endBattle((game,run)=>{finishBattle(d,game,run.battle);recordMonsterDefeats(game,run.battle.enemies,{won:true});});settleChampionVictory(d,session);assert.deepEqual(session.game.items,audit.remaining);}else if(r.outcome==='loss'){const old=session.run.snapshot.items;session.rollbackRun(game=>recoverTownParty(d,game));assert.deepEqual(session.game.items,old);}}
 return {...r,tuning,kitKey:fixture.kitKey,kit:process.env.KITS==='1'?fixture.kit:undefined,cost:fixture.supplies.cost,level:fixture.game.party[0].lv,apBudget:cfg.apBudget};}
function route(c,stage,trial){const {fixture,cfg}=setup(c,stage,true);return expedition(d,c.node,fixture,{...cfg,prepareRun:pinRevision,enemyPreview:(b)=>scaled(c,b.enemies),bounty:process.env.BOUNTY??'skip'},trial);}
const requested=process.env.CASES?new Set(JSON.parse(readFileSync(process.env.CASES))):null;
let list=kind==='arena'?arena:kind==='route'?sites.map(n=>{const all=single.filter(c=>c.site===n.id).sort((a,b)=>roleOrder.indexOf(b.role)-roleOrder.indexOf(a.role)||b.level-a.level);const c=all.find(c=>c.role!=='bounty')??all[0];return {...c,id:n.id};}):single;
if(requested)list=list.filter(c=>requested.has(c.id)||requested.has(c.site));
const jobs=list.flatMap(c=>stages.flatMap(stage=>trials.map(trial=>({c,stage,trial})))).filter((_,i)=>i%shard[1]===shard[0]);
const done=new Set(existsSync(out)?readFileSync(out,'utf8').trim().split('\n').filter(Boolean).map(l=>{const r=JSON.parse(l);assert.equal(r.sha,sha);assert.equal(r.hash,hash);assert.equal(r.label,label);return [r.id,r.stage,r.trial].join('/')}):[]);
for(const {c,stage,trial} of jobs){const k=[c.id,stage,trial].join('/');if(done.has(k))continue;const r=kind==='route'?route(c,stage,trial):battle(c,stage,trial);appendFileSync(out,JSON.stringify({...r,kind,id:c.id,site:c.site,star:c.star,role:c.role,enemyLevel:c.level,target:c.target,stage,trial,sha,hash,label})+'\n');if(process.env.QUIET!=='1')console.log(k,r.outcome,r.questions);}

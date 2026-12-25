import {grantFixtureArenaJobs} from '../job-arena/fixtures.mjs';
import { supplyJobMaterials } from '../job-material-fixture.mjs';
// Run from the repository root. Set CHARACTER to the baseline checkout's game/js/character.js.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {formations,prepareBenchmarkEnemies,spec} from '../star-winrate/measure.mjs';
import {rngFor,chooseAction} from '../../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {changeJob,learnBlock,learnAndEquipSkill,jobSkills,skillWeaponBlock,upgradeSkill,upgradeSkillBlock} from '../../js/growth.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {canEquip,gearDef,maxHp,maxMp} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {rollBattleLoot} from '../../js/loot.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {makeEnemy,enemyCanAct,createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,targetKind} from '../../js/battle.js';

const {equipRecommended}=await import(process.env.CHARACTER?pathToFileURL(process.env.CHARACTER):'../../js/character.js');
const live=await loadLiveData(), pin={};
pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin), rules=activeWorldEnemyCombatRules(d);
const parties=[
  ['warrior knight thief white_mage bard black_mage','monk knight hunter white_mage bard black_mage'],
  ['berserker paladin samurai white_mage dancer elementalist','gladiator knight warrior_monk apothecary shrine_maiden black_mage'],
  ['dark_knight dragoon gunner white_mage strategist witch','spellblade knight assassin cook ninja black_mage'],
  ['executioner paladin bounty_hunter white_mage beastmaster hexer','pirate ascetic merchant apothecary onmyoji summoner'],
  ['machinist puppeteer gambler white_mage jester necromancer','warrior knight archaeologist druid astrologer alchemist'],
  ['sword_saint hero gunner saint bard sage','overlord knight thief white_mage strategist demon_lord'],
].map(group=>group.map(row=>row.split(' ')));
assert.deepEqual(new Set(parties.flat(2)),new Set(d.jobs.map(j=>j.id)));
const star=Number(process.argv[2]), count=Number(process.argv[3]??6), inventories=Number(process.argv[4]??2), salt=Number(process.argv[5]??0);
const sites=d.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending);
const pools={};
for(const site of sites)for(const [role,rows] of Object.entries(formations(d,site,count,salt))){
  for(const row of rows)(pools[role]??=[]).push({...row,site:site.id});
}
const fixtures=[];
for(const [role,rows] of Object.entries(pools)){
  const rng=rngFor(9321+salt+star);
  for(let i=0;i<count;i++) {
    const [row]=rows.splice(Math.floor(rng()*rows.length),1);
    if(row)fixtures.push({...row,role});
  }
}
if(process.env.ONLY_ARENA)fixtures.length=0;
const tier=JOB_ARENA_TIERS[star-1];
if(tier){
  const run={enemyConceptRevision:activeEnemyConceptRevision(d)};
  pinEnemyActionCounts(d,run);
  const foes=[makeEnemy(enemyActionDataForRun(d,run),tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
  applyEnemyConcepts(run,foes);
  for(let i=0;i<count;i++)fixtures.push({role:'arena',site:tier.id,foes,seed:51451+salt+star*100+i});
}
assert(fixtures.length);
function setup(ids,index) {
  const g=createNewGame(d,defaultPartySpecs(d));
  g.gold=1e6;
  for(const tier of JOB_ARENA_TIERS.slice(0,star-1))grantFixtureArenaJobs(d,g,tier.id);
  for(const [i,m] of g.party.entries()){
    m.lv=star*10-(index%2?2:5);
    m.ap=spec.ap[star-1][2];
    for(const slot in m.equip)m.equip[slot]=null;
    supplyJobMaterials(d,g,i,ids[i]);
    if(ids[i]!==m.job)changeJob(d,g,i,ids[i]);
    const catalog=jobSkills(d,m.job,m).sort((a,b)=>Number(a.kind==='passive')-Number(b.kind==='passive') || a.stage-b.stage);
    for(let step=0;step<200;step++){
      const buy=catalog.find(s=>!learnBlock(d,m,s));
      if(buy){learnAndEquipSkill(d,m,buy.id);continue;}
      const up=catalog.find(s=>!upgradeSkillBlock(d,m,s));
      if(!up)break;
      upgradeSkill(d,m,up.id);
    }
  }
  const rng=rngFor(932781+star*100+index+salt);
  const seen=new Set();
  while(g.storage.gear.length<120){
    const site=sites[Math.floor(rng()*sites.length)];
    const drops=rollBattleLoot(d,g,site.id,1,[{monsterId:site.pool[0]}],rng).gear;
    for(const gear of drops){
      if(g.storage.gear.length>=120)break;
      g.storage.gear.push(gear);seen.add(gear.uid);
    }
  }
  assert(g.party.every(m=>m.loadout.actions.length));
  let enabled=0, active=0;
  for(const m of g.party){
    equipRecommended(d,g,m);
    assert(equipmentWeight(d,m).ok);
    for(const [slot,item] of Object.entries(m.equip))if(item)assert(canEquip(d,m,slot,item).ok);
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
    for(const id of [...m.loadout.actions,...m.loadout.ultimate]){
      active++;
      if(!skillWeaponBlock(d,m,d.skills.get(id)))enabled++;
    }
  }
  const equipped=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
  assert.deepEqual([...g.storage.gear,...equipped].map(x=>x.uid).sort(),[...seen].sort());
  g.storage.gear=[];
  return {g,enabled,active,weapons:g.party.map(m=>m.equip.weapon?gearDef(d,m.equip.weapon).kind:'none')};
}
function fight(original,{role,foes,site,floor,seed}){
  const g=structuredClone(original);
  const b=createBattle(d,g,{enemies:role==='arena'?structuredClone(foes):prepareBenchmarkEnemies(foes,{...rules,dungeonId:site,floor}),
    seed,canFlee:false,firstBattle:role!=='arena',horizonMpBudget:horizonAllowance(d,g)});
  let ticks=0;
  while(!b.result&&ticks++<1500){
    if(!nextTurn(d,g,b))break;
    if(!prepareQuizAction(d,g,b))continue;
    const i=b.turn.i, options=actionOptions(d,g,b,i);
    let a=chooseAction(d,g,b,options,{supportAware:true});
    if(b.enemies.some(e=>e.redesignCharge?.round===b.round&&e.redesignCharge.targets.includes(i)))a={type:'redesignGuard'};
    else if(options.ultimate&&!options.ultimate.reason&&options.ultimate.skill.kind==='attack'&&['skill','attack'].includes(a.type)){
      const u={type:'skill',skillId:options.ultimate.skill.id,target:b.enemies.findIndex(e=>e.hp>0)};
      if(['enemy','enemies'].includes(targetKind(d,u,g.party[i],b)))a=u;
    }
    setPending(b,a,{wordId:'recommendation'});
    if(resolvePending(d,g,b,true)?.blocked){
      setPending(b,{type:'attack',target:b.enemies.findIndex(enemyCanAct)},{wordId:'recommendation'});
      assert(!resolvePending(d,g,b,true)?.blocked);
    }
  }
  assert(['win','lose'].includes(b.result),'unfinished '+site+' '+seed+' '+b.result);
  return Number(b.result==='win');
}
for(const ids of parties[star-1])for(let index=0;index<inventories;index++){
  if(process.env.PARTY && ids[0]!==process.env.PARTY)continue;
  const {g,...setupInfo}=setup(ids,index);
  const results=fixtures.map(row=>[row.role,row.site,row.seed,fight(g,row)]);
  console.log(JSON.stringify({star,ids,index,lv:g.party[0].lv,...setupInfo,results}));
}

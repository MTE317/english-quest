// Verification only: current browser-load data and public encounter/reward helpers.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {battleRewards, makeEnemy} from '../../js/battle.js';
import {baseStat, xpToNext, levelCap} from '../../js/character.js';
import {makeEncounter} from '../../js/encounter.js';
import {createNewGame, defaultPartySpecs} from '../../js/game-state.js';
import {jobSkills, jobChangeFee, commonBlock} from '../../js/growth.js';
import {goldJobUnlockFee} from '../../js/temple.js';
import {fixedBattleRewards, snapshotRewardProfile} from '../../js/monster-rewards.js';
import {catalogMonsters, MONSTER_UNLOCK_THRESHOLDS} from '../../js/monster-catalog.js';
import {dropRefreshRole} from '../../js/drop-refresh.js';
import {dropRefreshMaterialCandidates, refreshBattlePowder} from '../../js/drop-refresh-materials.js';
import {goldForEnemy} from '../../js/loot.js';
import {pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
import {worldDataForRun} from '../../js/world-journey.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {rngFor} from '../../../sim/balance.mjs';

const loaded = await loadLiveData();
const run={worldVersion:loaded.worldRoutes.version,worldLayout:loaded.worldRoutes.layout,worldEncounterRevision:loaded.worldRoutes.encounterRevision,...activeWorldEnemyCombatRules(loaded)};
pinEnemyStatPreview(loaded,run);
const data = worldDataForRun(loaded,run);
const game = createNewGame(data, defaultPartySpecs(data));
const nodes = data.worldRoutes.nodes.filter(n => !n.pending && n.rank >= 1 && n.rank <= 7);
const visible = new Set(catalogMonsters(data).map(m => m.id));
const samplesPerSeason = 64;
const stats = ['hp','mp','str','dex','mag','mnd','def','res','spd','luk'];
const refLevels = [1,10,20,30,40,50,60,70];
const round = n => Math.round(n*1000)/1000;
const bucket = () => ({samples:0,xp:0,ap:0,gold:0});
const add = (out,xp,ap,gold) => { out.samples++; out.xp+=xp; out.ap+=ap; out.gold+=gold; };
const summarize = x => ({samples:x.samples, xp:round(x.xp/x.samples), ap:round(x.ap/x.samples), gold:round(x.gold/x.samples)});
const sum = ns => ns.reduce((a,b)=>a+b,0);
let cumulativeXP = 0;
const xpByLevel = Array.from({length:levelCap(data)},(_,i)=>{
  const lv=i+1, next=lv===levelCap(data)?null:xpToNext(data,lv);
  const row={lv,cumulativeXP,next}; cumulativeXP+=next??0; return row;
});

const jobs = data.jobs.map(job => {
  const member={...game.party[0],job:job.id,visitedJobs:[job.id],equip:{}};
  const skills=jobSkills(data,job.id,member);
  const costBySkill=skills.map(s=>({id:s.id,type:s.isFinal?'ultimate':s.kind==='passive'?'passive':'active',learn:s.apToLearn,upgrade:s.effect?.levels?.map(l=>l.ap)??[]}));
  return {id:job.id,tier:job.tier,name:job.name,fee:goldJobUnlockFee(data,job.id),firstChange:jobChangeFee(data,{visitedJobs:[]},job.id),
    baseStats:Object.fromEntries(refLevels.map(lv=>[lv,Object.fromEntries(stats.map(stat=>[stat,round(baseStat(data,{...member,lv},stat))]))])),
    skillCount:skills.length, learnAP:sum(costBySkill.map(s=>s.learn)), upgradeAP:sum(costBySkill.flatMap(s=>s.upgrade)),costBySkill};
});

const stars=Array.from({length:7},(_,i)=>{
  const star=i+1;
  const sites=nodes.filter(n=>n.rank===star);
  const idSet=new Set(sites.flatMap(n=>n.habitat.map(x=>x.id)).filter(x=>visible.has(x)));
  const roles = {}, battle=bucket();
  const dungeonRows=sites.map((n,ni)=>{
    const route=data.dungeonFloors.filter(row=>row.dungeonId===n.id);
    const location=bucket(), enemiesSeen=new Set();
    const targetLevel=(star-1)*10+1;
    const probe={party:[{...game.party[0],lv:targetLevel,equip:{},loadout:null}]};
    const record=(enemy,exp,ap,gold,role)=> {
      const item=(roles[role]??={...bucket(),ids:new Set(),lvMin:Infinity,lvMax:0});
      add(item,exp,ap,gold);
      item.ids.add(enemy.monsterId);
      item.lvMin=Math.min(item.lvMin,enemy.lv);
      item.lvMax=Math.max(item.lvMax,enemy.lv);
    };
    for(const [si,{id:season}] of data.seasons.entries()) for(let sample=0;sample<samplesPerSeason;sample++){
      const rng=rngFor(star*1000000+ni*10000+si*samplesPerSeason+sample);
      let eliteCount=0;
      for(const row of route) for(let k=0;k<row.battles;k++){
        const enemies=makeEncounter(data,n.id,row.floor,rng,{season,elites:true,maxElites:Math.max(0,(data.monsterElites?.maxPerExpedition??data.balance.dungeon?.elite_max_per_run??Infinity)-eliteCount),boss:row.lastBattleIsBoss&&k===row.battles-1,rowOverride:row});
        eliteCount+=enemies.filter(e=>e.eliteId).length;
        const fixed=fixedBattleRewards(data,enemies,n.id);
        assert(fixed?.every(Boolean),n.id+': '+JSON.stringify(enemies.map(e=>e.monsterId)));
        const xpAp=battleRewards(data,probe,{enemies,allies:[{statuses:{}}],forestGateExperienceMultiplier:run.forestGateApproach?.experienceSites?.includes(n.id)?run.forestGateApproach.experienceMultiplier:1},{dungeonId:n.id});
        const g=enemies.map(e=>goldForEnemy(data,n.id,e,()=>.5,route));
        add(location,xpAp.xp[0],xpAp.ap[0],sum(g)); add(battle,xpAp.xp[0],xpAp.ap[0],sum(g));
        for(const [j,e] of enemies.entries()){
          enemiesSeen.add(e.monsterId);
          const isSeasonal=data.monsterMaterialDrops?.drops.get(e.monsterId)?.role==='seasonal';
          const role=dropRefreshRole(data,e);
          record(e,fixed[j].exp,fixed[j].ap,g[j],role==='normal'&&isSeasonal?'seasonal':role);
        }
      }
    }
    // Bounty rows are one counterfactual kill per listed site/target, not a site appearance probability.
    for(const b of n.bounties??[]){
      const e=makeEnemy(data,b.id,{dungeonId:n.id});
      e.bounty=true; e.rewardProfile=snapshotRewardProfile(data,b.id);
      const reward=fixedBattleRewards(data,[e],n.id)?.[0];
      assert(reward,b.id);
      record(e,reward.exp,reward.ap,goldForEnemy(data,n.id,e,()=>.5,route)+(e.rewardProfile?.gold??b.rewardGold??0),'bounty');
    }
    const baseline=summarize(location);
    const battles=sum(route.map(r=>r.battles));
    return {id:n.id,name:n.name,region:n.region??1,battles,sections:n.sections.length,
      encounteredIds:enemiesSeen.size,catalogIds:n.habitat.map(x=>x.id),exits:n.exits.map(x=>Object.fromEntries(Object.entries(x).filter(([k])=>k!=='quests'))),
      battle:baseline,expedition:{xp:round(baseline.xp*battles),ap:round(baseline.ap*battles),gold:round(baseline.gold*battles)}};
  });
  for(const [role,r] of Object.entries(roles)){
    const accrualRole=role==='seasonal'?'normal':role;
    const example=[...r.ids].find(id=>dropRefreshMaterialCandidates(data,id,star,accrualRole).some(m=>data.essenceDefs.has(m.id)));
    roles[role]={...summarize(r),ids:r.ids.size,lv:[r.lvMin,r.lvMax],
      mana:data.dropRefreshMaterialCounts[accrualRole],
      essence:example?dropRefreshMaterialCandidates(data,example,star,accrualRole).find(m=>data.essenceDefs.has(m.id)):null,
      powderMaximumRule:refreshBattlePowder(data,[accrualRole])};
  }
  return {star,sites:dungeonRows.length,distinctCatalogIds:idSet.size,designedBattles:sum(dungeonRows.map(x=>x.battles)),
    lvProbe:(star-1)*10+1,battle:summarize(battle),roles,dungeonRows};
});

assert.deepEqual(stars.map(s=>s.star),[1,2,3,4,5,6,7]);
assert.equal(nodes.length,45);
assert.equal(jobs.length,50);
assert.equal(data.balance.loot_refresh.active,true);
assert.equal(jobs.reduce((n,j)=>n+j.skillCount,0),849);
assert(stars.every(row=>row.battle.xp>0), 'departure enemy stat snapshots must be applied');
assert.equal(stars[6].roles.boss.lv[0],70);
assert(stars.every(row=>row.battle.samples===row.designedBattles*data.seasons.length*samplesPerSeason));
const common= (data.commonTree??[]).map(node=>({id:node.id,lv:node.level,ap:node.apToLearn,name:node.name,block:commonBlock(data,{...game.party[0],lv:99,ap:100000},node)}));
const sourceCommit=execFileSync('git',['log','-1','--format=%H','--','data','game/js'],{encoding:'utf8'}).trim();
const report={sourceCommit,samplesPerSeason,worldLayout:data.worldRoutes.layout,enemyStatRevisions:run.enemyStatRevisions??{},initial:{jobs:game.party.map(m=>m.job),
  level:game.party[0].lv,ap:game.party.map(m=>m.ap),gold:game.gold,items:game.items},
catalog:{total:visible.size,thresholds:MONSTER_UNLOCK_THRESHOLDS},xpByLevel,jobs,common,stars};
const json=JSON.stringify(report,null,2)+'\n';
if(process.argv.includes('--write')) writeFileSync(new URL('./baseline-data.json',import.meta.url),json);
else process.stdout.write(json);

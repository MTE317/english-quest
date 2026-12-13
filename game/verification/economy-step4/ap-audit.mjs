// node game/verification/economy-step4/ap-audit.mjs [output-directory]
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {availableJobs, changeJobAndRecommend, equipBlock, equipSkill, isJobMastered, jobChangeFee,
  jobSkills, learnBlock, learnSkill, skillMaxLevel, upgradeSkill} from '../../js/growth.js';
import {createNewGame, defaultPartySpecs} from '../../js/game-state.js';
import {goldJobUnlockFee,unlockJob} from '../../js/temple.js';
import {battleRewards, makeEnemy} from '../../js/battle.js';
import {makeEncounter} from '../../js/encounter.js';
import {dropRefreshRole} from '../../js/drop-refresh.js';
import {fixedBattleRewards, snapshotRewardProfile} from '../../js/monster-rewards.js';
import {pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
import {worldDataForRun} from '../../js/world-journey.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {rngFor} from '../../../sim/balance.mjs';
import {apAward,apVariants,withApCosts} from './ap-variants.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const data=await loadLiveData();
const game=createNewGame(data,defaultPartySpecs(data));
const {minimumAp,minimumSkills}=data.skillRefresh.ultimate;
const cost=(skill,level=skillMaxLevel(skill))=>skill.apToLearn+skill.effect.levels.slice(0,level-1).reduce((n,l)=>n+l.ap,0);
const type=skill=>skill.isFinal?'ultimate':skill.kind==='passive'?'passive':'active';
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const nativeSkills=job=>jobSkills(data,job.id,game.party[0]);
const dataE=withApCosts({...data,skills:new Map(data.skills)},'E');
const skillRows=[],jobRows=[],buildRows=[];
const profiles=[
  ['single',[]],
  ['inherit_1_2',['knight','bard']],
  ['inherit_3_5',['knight','bard','white_mage','black_mage','thief']],
  ['completion_sample',['knight','bard','white_mage','black_mage','thief','elementalist','hunter','monk','paladin','ninja']],
];
function cheapestGate(skills) {
  // DP over distinct learned skills and legal levels. A state records exact spend,
  // required count (saturated at 3), and presence of active/passive directions.
  let states=new Map([['0/0/0',{total:0,count:0,mask:0,picks:[]}]]);
  const bound=minimumAp+Math.max(...skills.map(s=>cost(s)));
  for(const skill of skills){
    assert.equal(skill.effect.prerequisites.length,0,'extend solver for non-empty prerequisites');
    const next=new Map(states);
    for(const state of states.values()) for(let level=1;level<=skillMaxLevel(skill);level++){
      const total=state.total+cost(skill,level);
      if(total>bound) continue;
      const count=Math.min(minimumSkills,state.count+1), mask=state.mask|(type(skill)==='passive'?2:1);
      const key=[total,count,mask].join('/');
      if(!next.has(key)) next.set(key,{total,count,mask,picks:[...state.picks,[skill.id,level]]});
    }
    states=next;
  }
  return [...states.values()].filter(s=>s.count===minimumSkills&&s.mask===3&&s.total>=minimumAp)
    .sort((a,b)=>a.total-b.total)[0];
}
const learnTo=(d,m,id,level)=>{
  if(!m.learned.includes(id)) learnSkill(d,m,id);
  for(let l=(m.skillLevels?.[id]??1);l<level;l++) upgradeSkill(d,m,id);
};
for(const job of data.jobs){
  const skills=nativeSkills(job);
  const finals=skills.filter(s=>s.isFinal);
  assert.equal(finals.length,1,job.id);
  const final=finals[0], ordinary=skills.filter(s=>!s.isFinal);
  const gate=cheapestGate(ordinary);
  const gateE=cheapestGate(ordinary.map(s=>dataE.skills.get(s.id)));
  assert(gate&&gateE,job.id);
  for(const [d,path] of [[data,gate],[dataE,gateE]]){
    const m={...game.party[0],job:job.id,visitedJobs:[job.id],ap:path.total+final.apToLearn,learned:[],masteredJobs:[],skillLevels:{}};
    assert(learnBlock(d,m,final));
    for(const pick of path.picks) learnTo(d,m,...pick);
    learnSkill(d,m,final.id);
    assert.equal(m.ap,0);
  }
  let mastery,maximum;
  for(const [d,schedule,isBaseline] of [[data,skills,true],[dataE,skills.map(s=>dataE.skills.get(s.id)),false]]){
    const m={...game.party[0],job:job.id,visitedJobs:[job.id],ap:100000,learned:[],masteredJobs:[],skillLevels:{}};
    for(const s of schedule.filter(s=>!s.isFinal&&!s.effect.optional_mastery)) learnSkill(d,m,s.id);
    assert(!isJobMastered(d,m,job.id),'ultimate must still be missing: '+job.id);
    learnSkill(d,m,final.id);
    assert(isJobMastered(d,m,job.id));
    if(isBaseline) mastery=100000-m.ap;
    for(const s of schedule) learnTo(d,m,s.id,skillMaxLevel(s));
    assert.equal(100000-m.ap,sum(schedule.map(s=>cost(s))));
    if(isBaseline) maximum=100000-m.ap;
  }
  jobRows.push({job:job.id,name:job.name,tier:job.tier,skills:skills.length,
    active:ordinary.filter(s=>type(s)==='active').length,passive:ordinary.filter(s=>type(s)==='passive').length,
    ultimate:final.id,ultimateTrainingMin:gate.total,ultimateFee:final.apToLearn,ultimateTotalMin:gate.total+final.apToLearn,
    ultimateTrainingExample:gate.picks.map(p=>p.join(':')).join('|'),ultimateTotalMinE:gateE.total+final.apToLearn,
    mastery,allLearn:sum(skills.map(s=>s.apToLearn)),maximum,
    maximumE:sum(skills.map(s=>cost(dataE.skills.get(s.id)))),
    goldPartyUnlock:goldJobUnlockFee(data,job.id)??0,goldFirstVisit:jobChangeFee(data,{visitedJobs:[]},job.id)});
  for(const s of skills){
    const [lv2,lv3,lv4,lv5]=s.effect.levels.map(l=>l.ap);
    const e=dataE.skills.get(s.id),[eLv2,eLv3,eLv4,eLv5]=e.effect.levels.map(l=>l.ap);
    skillRows.push({id:s.id,job:job.id,name:s.name,type:type(s),kind:s.kind,capacity:s.cost,mp:s.mp,
      maxLevel:skillMaxLevel(s),learn:s.apToLearn,lv2,lv3,lv4,lv5,maxCost:cost(s),eLv2,eLv3,eLv4,eLv5,eMaxCost:cost(e),
      prerequisite:s.effect.prerequisites.map(p=>[p.id,p.level].join(':')).join('|'),
      mastery:!s.effect.optional_mastery,countsTowardUltimate:!s.isFinal});
  }
}
assert.equal(jobRows.length,50);
assert.equal(skillRows.length,849);
assert.deepEqual(['active','passive','ultimate'].map(t=>skillRows.filter(s=>s.type===t).length),[461,338,50]);
for(const [profile,donors] of profiles){
  // Costed native example with a Warrior base and handpicked legal skills;
  // non-equipped donor skills increase flexibility, not the shared caps.
  const g=createNewGame(data,defaultPartySpecs(data));
  let m=g.party[0];m.ap=100000;g.gold=100000;
  const nativeJob=m.job, ids=[];
  const pick=(job,level,quantity)=>{
    const eligible=jobSkills(data,job,m).filter(s=>!s.isFinal&&!s.effect.weapons?.length);
    const passive=eligible.filter(s=>type(s)==='passive').sort((a,b)=>a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
    const active=eligible.filter(s=>type(s)==='active').sort((a,b)=>a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
    const selected=[...passive.slice(0,Math.ceil(quantity/2)),...active.slice(0,Math.floor(quantity/2))];
    for(const s of selected){
      const target=Math.min(level,skillMaxLevel(s));
      learnTo(data,m,s.id,target);ids.push([s.id,target]);
    }
  };
  pick(nativeJob,5,6);
  for(const donor of donors){
    if(!availableJobs(data,g).some(j=>j.id===donor)) unlockJob(data,g,donor);
    changeJobAndRecommend(data,g,0,donor);m=g.party[0];
    pick(donor,3,profile==='completion_sample'?6:3);
  }
  if(m.job!==nativeJob){changeJobAndRecommend(data,g,0,nativeJob);m=g.party[0];}
  for(const [id] of ids){
    const s=data.skills.get(id);
    if(!equipBlock(data,m,s)) equipSkill(data,m,id);
  }
  buildRows.push({profile,mainJob:nativeJob,donors:donors.join('|'),totalAP:100000-m.ap,
    totalAPE:sum(ids.map(([id,lv])=>cost(dataE.skills.get(id),lv))),partyGold:100000-g.gold,
    learned:ids.map(x=>x.join(':')).join('|'),equipped:[...m.loadout.actions,...m.loadout.passives].join('|')});
}
const run={worldVersion:data.worldRoutes.version,worldLayout:data.worldRoutes.layout,worldEncounterRevision:data.worldRoutes.encounterRevision,...activeWorldEnemyCombatRules(data)};
pinEnemyStatPreview(data,run);
const world=worldDataForRun(data,run);
const bins=new Map();
function record(star,role,value){
  const key=[star,role].join('/');
  const rows=bins.get(key)??[];rows.push(value);bins.set(key,rows);
}
for(const [ni,node] of world.worldRoutes.nodes.filter(n=>!n.pending&&n.rank>=1&&n.rank<=7).entries()){
  const route=world.dungeonFloors.filter(r=>r.dungeonId===node.id);
  for(const [si,{id:season}] of world.seasons.entries()) for(let seed=0;seed<64;seed++){
    const rng=rngFor(90000+ni*512+si*64+seed);
    let elites=0,trip=0;
    for(const row of route) for(let k=0;k<row.battles;k++){
      const enemies=makeEncounter(world,node.id,row.floor,rng,{season,elites:true,maxElites:Math.max(0,(world.monsterElites?.maxPerExpedition??world.balance.dungeon?.elite_max_per_run??Infinity)-elites),boss:row.lastBattleIsBoss&&k===row.battles-1,rowOverride:row});
      elites+=enemies.filter(e=>e.eliteId).length;
      const rewards=fixedBattleRewards(world,enemies,node.id);
      assert(rewards?.every(Boolean),node.id);
      for(const [i,e] of enemies.entries()){
        const role=dropRefreshRole(world,e);
        const seasonal=world.monsterMaterialDrops?.drops.get(e.monsterId)?.role==='seasonal';
        record(node.rank,role==='normal'&&seasonal?'seasonal':role,rewards[i].ap);
      }
      const [pay]=battleRewards(world,{party:[game.party[0]]},{enemies,allies:[{statuses:{}}]},{dungeonId:node.id}).ap;
      assert.equal(pay,sum(rewards.map(r=>r.ap)));
      record(node.rank,'battle',pay);trip+=pay;
      for(const variant of apVariants) record(node.rank,'battle_'+variant,apAward(pay,node.rank,variant));
    }
    record(node.rank,'expedition',trip);
  }
  for(const b of node.bounties??[]){
    const e=makeEnemy(world,b.id,{dungeonId:node.id});
    e.bounty=true;e.rewardProfile=snapshotRewardProfile(world,b.id);
    const reward=fixedBattleRewards(world,[e],node.id)?.[0];
    assert(reward,b.id);record(node.rank,'bounty',reward.ap);
  }
}
const incomeRows=[...bins].map(([key,values])=>{
  const [star,role]=key.split('/');
  values.sort((a,b)=>a-b);
  const percentile=p=>values[Math.round((values.length-1)*p)];
  return {star:Number(star),role,n:values.length,min:values[0],p10:percentile(.1),median:percentile(.5),p90:percentile(.9),max:values.at(-1),mean:Number((sum(values)/values.length).toFixed(3))};
}).sort((a,b)=>a.star-b.star||a.role.localeCompare(b.role,'en'));
const dir=resolve(process.argv[2]??fileURLToPath(new URL('.',import.meta.url)));
mkdirSync(dir,{recursive:true});
function csv(filename,rows){
  const keys=Object.keys(rows[0]), escape=x=>'"'+String(x??'').replaceAll('"','""')+'"';
  writeFileSync(resolve(dir,filename),[keys,...rows.map(row=>keys.map(k=>row[k]))].map(row=>row.map(escape).join(',')).join('\n')+'\n');
}
csv('ap-skills.csv',skillRows);
csv('ap-jobs.csv',jobRows);
csv('ap-income.csv',incomeRows);
csv('ap-builds.csv',buildRows);
const summary={sourceCommit,initial:game.party.map(m=>m.ap),ultimate:{minimumAp,minimumSkills},capacity:data.skillRefresh.capacity,
  oldTree:data.commonTree.filter(n=>n.kind!=='retired').map(n=>[n.id,n.apToLearn]),
  ranges:Object.fromEntries(['mastery','maximum','maximumE','ultimateTotalMin'].map(k=>[k,[Math.min(...jobRows.map(r=>r[k])),Math.max(...jobRows.map(r=>r[k]))]])),
  totals:{learn:sum(jobRows.map(r=>r.allLearn)),maximum:sum(jobRows.map(r=>r.maximum)),maximumE:sum(jobRows.map(r=>r.maximumE))}};
writeFileSync(resolve(dir,'ap-summary.json'),JSON.stringify(summary,null,2)+'\n');
console.log(summary,buildRows.map(r=>[r.profile,r.totalAP,r.totalAPE,r.partyGold]),incomeRows.filter(r=>r.role==='battle').map(r=>[r.star,r.mean]));

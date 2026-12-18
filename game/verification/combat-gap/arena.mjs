// Native arena engine, paired fixed growth/answered RNG; no browser or live save writes.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,profiles} from '../star-winrate/measure.mjs';
import {JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,JOB_ARENA_TIERS,arenaCanChallenge,grantArenaJobs} from '../../js/arena-jobs.js';
import {availableJobs,jobSkills,learnBlock,learnAndEquipSkill,changeJob,jobWeightPlan,usedCapacity,capacity} from '../../js/growth.js';
import {canEquip,gearDef,maxHp,maxMp} from '../../js/character.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {applyEnemyConcepts,activeEnemyConceptRevision} from '../../js/enemy-concepts.js';
import {enemyActionDataForRun,pinEnemyActionCounts} from '../../js/enemy-action-order.js';
import {createBattle,makeEnemy,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,targetKind,collectBattleHits} from '../../js/battle.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';

const data=await loadLiveData();
const n=Number(process.env.N??24), seedBase=Number(process.env.SEED??901000);
const tiers=(process.env.TIERS??'1,2,3,4,5').split(',').map(Number);
const multipliers=(process.env.MULTIPLIERS??'1,1.25,1.5,2,3,4').split(',').map(Number);
const accuracyList=(process.env.ACCURACY??'.8,.95').split(',').map(Number);
const tacticsList=process.env.TACTICS==='probe'?[]:(process.env.TACTICS??'normal,tactics').split(',');
const rosterList=(process.env.ROSTER??'previous').split(',');
const quality=process.env.QUALITY??'common';
const axis=process.env.AXIS??'used';
const probeKind=process.env.PROBE_KIND??'main';
const gearStarOnly=Number(process.env.GEAR_STAR??0);
const strFactor=Number(process.env.STR_FACTOR??1), magFactor=Number(process.env.MAG_FACTOR??1);
const pick=[null,'paladin','spellblade','merchant','astrologer'];
const mean=(a,n)=>+(a/n).toFixed(4);

function setup(t,star,{starter=false,style='previous',quality:gearQuality=quality}={}){
  const p=profiles.find(x=>x.star===t.rank&&x.id===(starter?'S0':'S2'));
  const {game}=fixture(data,{...p,lv:t.recommendedLevel,offset:star-t.rank,
    ...(starter?{}:gearQuality==='ready'?{rarities:[[2,100]],enh:[5],useful:.5}:gearQuality==='prepared'?{rarities:[[0,100]],enh:[3],useful:0}:{rarities:[[0,100]],enh:[0],useful:0})
  },{supplies:'starter-budget'});
  for(const prior of JOB_ARENA_TIERS.slice(0,t.rank-1)) grantArenaJobs(data,game,prior.id);
  assert(arenaCanChallenge(game,t.id));
  if(style==='previous'&&t.rank>1){
    const index=[null,1,5,3,5][t.rank-1], m=game.party[index], job=pick[t.rank-1];
    const plan=jobWeightPlan(data,m,job);
    changeJob(data,game,index,job,{removeUids:plan?.removed?.map(x=>x.uid)??[]});
    // AP budget, visited classes and starting-job equipped skills remain real.
    for(const skill of jobSkills(data,job,m).sort((a,b)=>a.apToLearn-b.apToLearn||a.id.localeCompare(b.id)))
      if(!learnBlock(data,m,skill))learnAndEquipSkill(data,m,skill.id);
  }
  const permitted=new Set(availableJobs(data,game).map(j=>j.id));
  assert.deepEqual(permitted.size,[8,17,26,35,44][t.rank-1]);
  assert(!t.jobs.some(id=>permitted.has(id)));
  for(const m of game.party){
    assert(permitted.has(m.job));
    for(const j of m.visitedJobs)assert(permitted.has(j));
    for(const [slot,g] of Object.entries(m.equip))if(g){
      assert(canEquip(data,m,slot,g).ok,'illegal '+m.job+' '+slot);
      if(!starter)assert.equal(gearDef(data,g).star,star,'unmatched star');
    }
    const used=usedCapacity(data,m), caps=capacity(data,m);
    assert(used.actions<=caps.actions&&used.passives<=caps.passives);
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  assertExpeditionWeight(data,game);
  return game;
}

function enemyAndBattle(t,g,seed,factor){
  const run={challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,arenaTier:t.id,
    enemyConceptRevision:activeEnemyConceptRevision(data)};
  pinEnemyActionCounts(data,run);
  const e=makeEnemy(enemyActionDataForRun(data,run),t.enemyId,{lv:t.recommendedLevel,boss:true});
  applyEnemyConcepts(run,[e]);
  e.str=Math.round(e.str*strFactor);e.mag=Math.round(e.mag*magFactor);
  if (['spd','def','res'].includes(axis)) {
    assert(Number.isFinite(e[axis]), 'unavailable arena stat '+axis);
    e[axis]=Math.round(e[axis]*factor);
  }
  const actions=e.skillProfile.skills.filter(s=>['attack','charge'].includes(s.kind));
  for(const [key,isMagic] of [['str',false],['mag',true]])
    if((axis==='used'||axis===key)&&actions.some(s=>s.magic===isMagic))e[key]=Math.round(e[key]*factor);
  const b=createBattle(data,g,{enemies:[e],seed,canFlee:true,horizonMpBudget:horizonAllowance(data,g)});
  return {e,b};
}

function tactical(g,b,o){
  const actor=b.turn.i, target=0;
  let a=chooseAction(data,g,b,o,{supportAware:true});
  const guardian=['knight','paladin'].includes(g.party[actor].job);
  const charged=b.enemies.some(e=>e.redesignCharge?.round===b.round);
  if((charged||(guardian&&b.round===1))&&['attack','skill'].includes(a.type)&&
    !(a.skillId&&/heal|cure|revive/.test(data.skills.get(a.skillId)?.kind??'')))return {type:'redesignGuard'};
  if(o.ultimate&&!o.ultimate.reason&&o.ultimate.skill.kind==='attack'&&['attack','skill'].includes(a.type)){
    const u={type:'skill',skillId:o.ultimate.skill.id,target};
    if(['enemy','enemies'].includes(targetKind(data,u,g.party[actor],b)))a=u;
  }
  return a;
}

function battle(t,template,seed,accuracy,mode,factor){
  const g=structuredClone(template), {b}=enemyAndBattle(t,g,seed,factor);
  const rand=rngFor(seed^0x5f3759df), max=g.party.map(m=>maxHp(data,m));
  let ticks=0,q=0,koRoundOne=null,oneHitKO=0,guardedHits=0,guardSurvival=0,guards=0,damage=0,items=0;
  const track=(advance)=>{
    const pre=g.party.map(m=>m.hp);const guarded=b.allies.map(a=>a.redesignGuard?.through>=b.round);
    for(const h of collectBattleHits(b,advance))if(h.target.side==='ally'&&h.source?.side==='enemy'&&h.source.direct){
      const i=h.target.i;damage+=h.damage;
      if(pre[i]===max[i]&&h.damage>=max[i]&&g.party[i].hp<=0)oneHitKO++;
      if(guarded[i]){guardedHits++;guardSurvival+=Number(g.party[i].hp>0);}
    }
  };
  while(!b.result&&ticks++<1400&&q<400){
    const firstRoundSnapshot=()=>{if(koRoundOne==null&&b.round>1)koRoundOne=g.party.filter(m=>m.hp<=0).length;};
    let ok;track(()=>{ok=nextTurn(data,g,b,{onEnemyAction:firstRoundSnapshot});});firstRoundSnapshot();if(!ok)break;
    if(!prepareQuizAction(data,g,b))continue;
    const i=b.turn.i,o=actionOptions(data,g,b,i);
    const a=mode==='normal'?{type:'attack',target:0}:tactical(g,b,o);
    if(a.type==='redesignGuard')guards++;
    if(a.type==='item')items++;
    setPending(b,a,{wordId:'arena-firepower'});const answer=rand()<accuracy;q++;
    track(()=>resolvePending(data,g,b,answer));
  }
  return {wins:Number(b.result==='win'),timeouts:Number(!['win','lose'].includes(b.result)),
    q,rounds:b.round,koRoundOne:koRoundOne??g.party.filter(m=>m.hp<=0).length,oneHitKO,guards,guardedHits,guardSurvival,damage,items,
    totalHpHp:g.party.reduce((sum,m,i)=>sum+Math.max(0,m.hp)/max[i],0)/6,
    winningHp:b.result==='win'?g.party.reduce((sum,m,i)=>sum+Math.max(0,m.hp)/max[i],0)/6:0};
}

function probe(t,templates,factor){
  const out=[];
  const start=templates.at(-1);
  const attackTypes=[false,true];
  for(const magic of attackTypes){
    const candidate=makeEnemy(data,t.enemyId,{lv:t.recommendedLevel,boss:true})
      .skillProfile.skills.filter(s=>s.magic===magic&&['attack','charge'].includes(s.kind))
      .sort((a,b)=>Number(b.kind==='attack')-Number(a.kind==='attack')
        ||(probeKind==='peak'?0:Number(Boolean(a.when?.targetHasAny))-Number(Boolean(b.when?.targetHasAny))||b.weight-a.weight)
        ||b.power-a.power)[0];
    if(!candidate)continue;
    for(const [{game,star},mode] of templates.flatMap(x=>['none','right','wrong'].map(m=>[x,m]))){
      let total=0,landed=0,ko=0;
      for(let k=0;k<n;k++){
        const g=structuredClone(game);
        // Keep weapons and skills fixed, swap only defensive gear of identical quality.
        for(const [i,m] of g.party.entries()){
          for(const slot of ['weapon','accessory1','accessory2'])m.equip[slot]=structuredClone(start.game.party[i].equip[slot]);
          if(m.equip.offhand&&gearDef(data,m.equip.offhand)?.slot==='weapon')m.equip.offhand=structuredClone(start.game.party[i].equip.offhand);
          m.loadout={actions:[],passives:[],ultimates:[],ultimate:null};
          m.hp=maxHp(data,m);m.mp=maxMp(data,m);
        }
        assertExpeditionWeight(data,g);
        const {e,b}=enemyAndBattle(t,g,seedBase+700000+k+31*t.rank,factor);
        // Fix exactly one selected attack for this controlled probe, without changing power, element, scope or flags.
        // Conditions and targeting are fixed across defense arms; full fights above use untouched AI.
        const isolated={...candidate,when:{},priority:99};
        if(isolated.kind==='charge') {
          b.round=2;e.redesignCharge={round:2,targets:[0,1,2,3,4,5],skill:isolated};
        }else{
          b.round=2; e.skillProfile.skills=[isolated];
        }
        if(mode!=='none'){
          for(let i=0;i<6;i++){
            b.turn={side:'ally',i};setPending(b,{type:'redesignGuard'},{wordId:'arena-guard'});
            resolvePending(data,g,b,mode==='right');
          }
        }
        const before=g.party.map(m=>m.hp);
        b.turn=null;b.queue=isolated.kind==='charge'?[]:[{side:'enemy',i:0},{side:'ally',i:5}];
        const hits=collectBattleHits(b,()=>nextTurn(data,g,b));
        const counted=new Set();
        for(const h of hits)if(h.target.side==='ally'&&h.source?.side==='enemy'&&h.source.direct&&!counted.has(h.target.i)){
          const i=h.target.i;counted.add(i);total+=h.damage/before[i];landed++;ko+=Number(h.damage>=before[i]);
        }
      }
      out.push({magic,attackId:candidate.id,star,mode,landed,ko,meanHp:landed?mean(total,landed):null});
    }
  }
  return out;
}

const rows=[];
for(const t of JOB_ARENA_TIERS.filter(x=>tiers.includes(x.rank)))for(const roster of rosterList){
  const templates=[...new Set([Math.max(1,t.rank-2),Math.max(1,t.rank-1),t.rank])]
    .map(star=>({star,label:'matched',game:setup(t,star,{style:roster})}));
  const matched=templates.slice();
  const growth=g=>g.party.map(m=>({job:m.job,lv:m.lv,ap:m.ap,known:m.learned,loadout:m.loadout}));
  for(const {game} of matched)assert.deepEqual(growth(game),growth(matched[0].game),'gear-only battle changed class, growth, AP, or skill loadout');
  if(t.rank===1)templates.unshift({star:1,label:'starter',game:setup(t,1,{starter:true,style:roster})});
  for(const m of multipliers){
    for(const {game,star,label} of templates.filter(x=>!gearStarOnly||x.star===gearStarOnly))for(const accuracy of accuracyList)for(const tactic of tacticsList){
      const totals={};
      for(let k=0;k<n;k++)for(const [key,value] of Object.entries(battle(t,game,seedBase+t.rank*10000+k,accuracy,tactic,m)))
        totals[key]=(totals[key]??0)+value;
      const {e}=enemyAndBattle(t,structuredClone(game),0,m);
      rows.push({tier:t.rank,n,seedBase,accuracy,tactic,roster,quality,star,label,level:t.recommendedLevel,
        jobs:game.party.map(p=>p.job),budgetGold:game.gold,items:game.items,
        stats:{str:e.str,mag:e.mag,spd:e.spd,def:e.def,res:e.res},axis,strFactor,magFactor,multiplier:m,...totals,winningHp:totals.wins?mean(totals.winningHp,totals.wins):null});
    }
    if(process.env.PROBE==='1')rows.push({tier:t.rank,quality,roster,axis,probeKind,strFactor,magFactor,multiplier:m,probe:probe(t,matched,m)});
  }
}
const output=JSON.stringify(rows,null,2)+'\n';
if(process.env.OUT)writeFileSync(process.env.OUT,output);else console.log(output);

import {grantFixtureArenaJobs,markFixtureArenaGate} from './fixtures.mjs';
// Spoiler-free aggregate validation using official star-winrate S0-S4 fixtures.
// CLI: n star hpScale attackScale seedOffset revision accuracy stages (comma separated)
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,profiles,spec} from '../star-winrate/measure.mjs';
import {JOB_ARENA_TIERS,grantArenaJobs} from '../../js/arena-jobs.js';
import {availableJobs} from '../../js/growth.js';
import {installMonsterSkills} from '../../js/monster-skills.js';
import {makeEnemy,createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,targetKind} from '../../js/battle.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';

const data=await loadLiveData();
const n=Number(process.argv[2]??24),star=Number(process.argv[3]??0),hpScale=Number(process.argv[4]??1),attackScale=Number(process.argv[5]??1);
const offset=Number(process.argv[6]??0),revision=process.argv[7]??'v2',accuracy=Number(process.argv[8]??spec.accuracy);
const stages=new Set((process.argv[9]??'S0,S1,S2,S3,S4').split(','));
if(!Number.isInteger(n)||n<1||!Number.isInteger(star)||star<0||star>5||!(hpScale>0)||!(attackScale>0)||
  !Number.isInteger(offset)||!['v1','v2'].includes(revision)||!(accuracy>=0&&accuracy<=1))throw Error('検証引数が不正です');
if(revision==='v1'){
  // Archived old enemies are loaded only in this comparison process, never in the playable catalog.
  const old=JSON.parse(readFileSync(new URL('legacy-v1.json',import.meta.url),'utf8'));
  const profiles={};
  for(const [i,row] of old.bosses.entries()){
    data.monsters.set(row.id,{id:row.id,name:row.name,icon:'⚔',rank:i+1,dungeons:[],types:row.types,
      weak:row.weak,resist:row.resist,strongWeak:[],immune:[],statusAffinity:row.statusAffinity,tactics:null,
      hpMul:1,atkMul:1,defMul:1,resMul:1,spdMul:1,magicRate:0,status:null,statusRate:0,
      attackElement:row.attackElement,season:'',replaces:null,isBoss:true,role:'boss',arenaOnly:false,
      fixedStats:{...row.stats},baseExp:0,baseAp:0,eliteEligible:false});
    profiles[row.id]={...row.profile,level:row.stats.level,role:'boss'};
  }
  const original=data.monsterSkills;installMonsterSkills(data,{monsters:profiles});data.monsterSkills=original;
}
const mean=(total,n)=>Math.round(total/n*100)/100;
for(const tier of JOB_ARENA_TIERS.filter(t=>!star||t.rank===star)){
  for(const p of profiles.filter(p=>p.star===tier.rank&&p.stage<5&&stages.has(p.id))){
    const {game:template}=fixture(data,p,{supplies:'shop'});
    for(const prior of JOB_ARENA_TIERS.slice(0,tier.rank-1))grantFixtureArenaJobs(data,template,prior.id);
    markFixtureArenaGate(template,tier.id);
    const allowed=new Set(availableJobs(data,template).map(j=>j.id));
    if(template.party.some(m=>!allowed.has(m.job)))throw Error('未解放のジョブが検証編成に含まれます。');
    let wins=0,timeout=0,questionTotal=0,koTotal=0,lossRounds=0,itemTotal=0;
    for(let k=0;k<n;k++){
      const seed=offset+tier.rank*100000+p.stage*1000+k+1,g=structuredClone(template),rng=rngFor(seed^0x5f3759df);
      const enemyId=revision==='v1'?'job_trial_'+tier.rank:tier.enemyId;
      const enemies=[makeEnemy(data,enemyId,{lv:tier.recommendedLevel,boss:true})];
      for(const e of enemies){e.hp=e.maxHp=Math.round(e.maxHp*hpScale);e.str*=attackScale;e.mag*=attackScale;}
      const b=createBattle(data,g,{enemies,seed,canFlee:false});let ticks=0,questions=0,items=0;
      while(!b.result&&ticks++<1500&&questions<400){
        if(!nextTurn(data,g,b))break;
        if(!prepareQuizAction(data,g,b))continue;
        const i=b.turn.i,o=actionOptions(data,g,b,i);
        let a=chooseAction(data,g,b,o,{supportAware:true});
        if(o.ultimate&&!o.ultimate.reason&&o.ultimate.skill.kind==='attack'&&['attack','skill'].includes(a.type)){
          const u={type:'skill',skillId:o.ultimate.skill.id,target:b.enemies.findIndex(e=>e.hp>0)};
          if(['enemy','enemies'].includes(targetKind(data,u,g.party[i],b)))a=u;
        }
        setPending(b,a,{wordId:'arena-verification'});resolvePending(data,g,b,rng()<accuracy);questions++;
        if(a.type==='item')items++;
      }
      wins+=Number(b.result==='win');timeout+=Number(!['win','lose'].includes(b.result));
      lossRounds+=Number(b.result==='lose'&&b.round>=(data.balance.battle_formulas?.max_rounds??50)&&g.party.some(m=>m.hp>0));
      questionTotal+=questions;koTotal+=g.party.filter(m=>m.hp<=0).length;itemTotal+=items;
    }
    console.log(JSON.stringify({revision,star:tier.rank,stage:p.id,n,wins,timeout,roundLimitLoss:lossRounds,
      meanQuestions:mean(questionTotal,n),meanKO:mean(koTotal,n),meanItems:mean(itemTotal,n),accuracy,seedOffset:offset}));
  }
}

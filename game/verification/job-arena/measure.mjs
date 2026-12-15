// Spoiler-free aggregate validation using the official star-winrate S0-S4 fixtures.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,profiles,spec} from '../star-winrate/measure.mjs';
import {JOB_ARENA_TIERS,grantArenaJobs} from '../../js/arena-jobs.js';
import {availableJobs} from '../../js/growth.js';
import {makeEnemy,createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,targetKind} from '../../js/battle.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';
const data=await loadLiveData();
const n=Number(process.argv[2]??24), star=Number(process.argv[3]??0), hpScale=Number(process.argv[4]??1), attackScale=Number(process.argv[5]??1);
for(const tier of JOB_ARENA_TIERS.filter(t=>!star||t.rank===star)){
  for(const p of profiles.filter(p=>p.star===tier.rank&&p.stage<5)){
    const {game:template}=fixture(data,p,{supplies:'shop'});
    for(const prior of JOB_ARENA_TIERS.slice(0,tier.rank-1))grantArenaJobs(data,template,prior.id);
    const allowed=new Set(availableJobs(data,template).map(j=>j.id));
    if(template.party.some(m=>!allowed.has(m.job)))throw Error('未解放のジョブが検証編成に含まれます。');
    let wins=0,timeout=0;
    for(let k=0;k<n;k++){
      const seed=tier.rank*100000+p.stage*1000+k+1,g=structuredClone(template),rng=rngFor(seed^0x5f3759df);
      const enemies=[makeEnemy(data,tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
      for(const e of enemies){e.hp=e.maxHp=Math.round(e.maxHp*hpScale);e.str*=attackScale;e.mag*=attackScale;}
      const b=createBattle(data,g,{enemies,seed,canFlee:false});let ticks=0,questions=0;
      while(!b.result&&ticks++<1500&&questions<400){
        if(!nextTurn(data,g,b))break;
        if(!prepareQuizAction(data,g,b))continue;
        const i=b.turn.i,o=actionOptions(data,g,b,i);
        let a=chooseAction(data,g,b,o,{supportAware:true});
        if(o.ultimate&&!o.ultimate.reason&&o.ultimate.skill.kind==='attack'&&['attack','skill'].includes(a.type)){
          const u={type:'skill',skillId:o.ultimate.skill.id,target:b.enemies.findIndex(e=>e.hp>0)};
          if(['enemy','enemies'].includes(targetKind(data,u,g.party[i],b)))a=u;
        }
        setPending(b,a,{wordId:'arena-verification'});resolvePending(data,g,b,rng()<spec.accuracy);questions++;
      }
      wins+=Number(b.result==='win');timeout+=Number(!['win','lose'].includes(b.result));
    }
    console.log(JSON.stringify({star:tier.rank,stage:p.id,n,wins,timeout}));
  }
}

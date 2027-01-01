// All state belongs to the serialized enemy snapshot. No extra queue entries.
import {currentMonsterRole} from './enemy-placement-role.js';
import {redesignAvailable} from './enemy-actions-v2.js?v=enemy-redesign-runtime-3';

const profile=e=>e.skillProfile?.strongExpansion?e.skillProfile:null;
const state=e=>e.strongExpansionState??={};
const spec=e=>profile(e)?.special;
const named=(options,name)=>options.find(o=>o.skill.name===name);
const force=o=>o?[{...o,skill:{...o.skill,priority:1}}]:[];
const basic=options=>options.filter(o=>o.skill.basic).map(o=>({...o,skill:{...o.skill,weight:65}}));
const shieldDown=(e,round,log)=>{
  const s=state(e);
  if(s.shieldRemoved!=null)return;
  s.shieldRemoved=round;log(e.name+'の'+spec(e).name+'が消滅した');
};
function phase(e,p,log){
  const s=state(e), cfg=spec(e).phases[p];
  if(s.phase===p)return;
  s.phase=p;s.phaseActions=0;
  for(const [element,affinity] of Object.entries(cfg.affinityOverrides)){
    for(const key of ['weak','strongWeak','resist','immune'])e[key]=(e[key]??[]).filter(id=>id!==element);
    const field={'弱点':'weak','大弱点':'strongWeak','耐性':'resist','無効':'immune'}[affinity];
    if(field)e[field].push(element);
  }
  log(e.name+'は'+({open:'開膜形態',closed:'骨膜形態',near:'近界',far:'遠界'}[p])+'になった');
}
export function strongExpansionRoundStart(b,log){
  for(const e of b.enemies){
    if(!profile(e)||e.hp<=0)continue;
    const p=spec(e),s=state(e);
    if(p?.alternateAt==='roundStart')phase(e,b.round%2?'near':'far',log);
    if(p?.hpThreshold){
      if(!s.phase)phase(e,'closed',log);
      if(s.phase==='closed'&&(s.phasePendingRound!=null&&s.phasePendingRound<=b.round||e.hp/e.maxHp<=p.hpThreshold)){
        phase(e,'open',log);delete s.phasePendingRound;
      }
    }
    if(p?.reduction&&b.round===1)log(e.name+'の'+p.name+'が展開された');
  }
}
// Observe the threshold after any resolved action (including status ticks).
// Record it once; the actual affinity/skill change still happens next round.
export function strongExpansionNoticeTransitions(b,log){
  for(const e of b.enemies){
    const p=spec(e);
    if(!p?.hpThreshold||e.hp<=0||e.hp/e.maxHp>p.hpThreshold)continue;
    const s=state(e);
    if(s.phase!=='closed'||s.phasePendingRound!=null)continue;
    s.phasePendingRound=b.round+1;
    log(e.name+'は形態変化の兆しを見せた');
  }
}
function clearPending(e){
  const s=state(e);
  if(s.pending?.buff){
    const {stat,rate}=s.pending.buff;
    if(e.buffs?.[stat]?.[0]===rate)delete e.buffs[stat];
  }
  delete s.pending;
}
export function strongExpansionEndRound(b,log){
  strongExpansionNoticeTransitions(b,log);
  for(const e of b.enemies){
    if(!profile(e))continue;
    const p=spec(e),s=state(e);
    if(p?.expireEndRound===b.round)shieldDown(e,b.round,log);
  }
}
export function strongExpansionDamageFactor(e,magic,elements,parts){
  const p=spec(e);
  if(!p?.reduction||state(e).shieldRemoved!=null)return 1;
  const factor=(m,els)=>(p.damageMode==='magic')===m&&!els.includes(p.counterElement)?1-p.reduction:1;
  if(parts?.length){const total=parts.reduce((n,x)=>n+x.damage,0);
    if(total>0)return parts.reduce((n,x)=>n+x.damage*factor(x.magic,[x.element]),0)/total;}
  return factor(magic,elements);
}
export function strongExpansionOnHit(e,round,{elements,magic,damage},log){
  const p=spec(e);
  if(!p||damage<=0)return;
  const s=state(e);
  if(p.reduction&&elements.includes(p.counterElement))shieldDown(e,round,log);
  if(s.pending?.special&&elements.includes(p.counterElement))s.pending.countered=true;
  if(p.triggerMode==='magicDirectDamage'&&magic&&!s.specialUsed){
    s.specialUsed=true;s.pending={special:true,round};
    log(e.name+'の'+p.name+'が発動した');
  }
}
function supportFriends(data,b,index,option){
  const skill=option.skill;
  const acceptable=i=>{
    const e=b.enemies[i];
    if(i===index||e.hp<=0||e.rare||e.bounty||e.boss||e.statuses?.petrify||currentMonsterRole(data,e.monsterId)!=='normal')return false;
    if(skill.speciesFilter==='機械'&&!e.types.includes('machine'))return false;
    if(skill.speciesFilter?.startsWith('生体系')&&e.types.some(t=>['machine','golem','undead','ghost'].includes(t)))return false;
    if(skill.supportTarget?.startsWith('アンデッド')&&!e.types.includes('undead'))return false;
    return true;
  };
  if(skill.targets==='self')return option;
  const friends=(option.friends??[]).filter(acceptable);
  if(friends.length)return {...option,friend:friends[0],friends};
  if(skill.supportTarget?.includes('単独なら自身')&&!b.enemies.some((e,i)=>i!==index&&e.hp>0)&&!b.enemies[index].buffs?.[skill.stat])return {...option,friend:index,friends:[index]};
  return null;
}
export function strongExpansionOptions(data,b,index,options){
  const e=b.enemies[index],p=profile(e);
  if(!p)return options;
  const s=state(e),special=spec(e);
  const normal=()=>basic(options);
  if(s.pending){
    if(b.round>s.pending.round){
      const release=s.pending.special
        ?named(options,s.pending.countered?special.weakSkill:special.strongSkill)
        :options.find(o=>o.skill.releaseOf===s.pending.id);
      if(release)return force(release);
      // The authored release waits for the first usable slot, not merely the
      // next calendar round. Insufficient MP or an exhausted use limit cancels it.
      const authored=s.pending.special
        ? p.skills.find(k=>k.name===(s.pending.countered?special.weakSkill:special.strongSkill))
        : p.skills.find(k=>k.releaseOf===s.pending.id);
      if(!authored||e.mp<authored.mp||
         (authored.maxUses!=null&&(e.skillUses?.[authored.id]??0)>=authored.maxUses))clearPending(e);
      return normal();
    }
    return normal();
  }
  if(special?.prepareFromRound&&b.round>=special.prepareFromRound&&!s.specialUsed){
    const skill={id:e.monsterId+'_special_prepare',name:special.name,kind:'strongPrepare',mp:0,
      weight:1,targets:0,magic:false,specialPrepare:true};
    if(redesignAvailable(e,skill,b.round))return force({skill,targets:options[0]?.targets??[]});
  }
  if(special?.hpThreshold&&s.phase==='open'){
    const names=special.phases.open.skills, ordered=[names[(s.phaseActions??0)%2],names[1-(s.phaseActions??0)%2]];
    return force(named(options,ordered[0])??named(options,ordered[1])) ;
  }
  if(special?.alternateAt&&s.phase==='far'){
    const names=special.phases.far.skills;
    return force(named(options,names[0])??named(options,names[1]));
  }
  if(special?.afterSkillMaxUses&&s.shieldRemoved!=null&&b.round>s.shieldRemoved){
    const after=named(options,special.afterSkill);
    if(after)return force(after);
  }
  const alternation=p.skills.find(k=>k.alternate);
  if(alternation){
    const wanted=(s.actions??0)%2?options.find(o=>o.skill.id===alternation.id):options.find(o=>o.skill.basic);
    return force(wanted??options.find(o=>o.skill.basic)??options.find(o=>o.skill.id===alternation.id));
  }
  // A self fallback is not returned by the native enemy-side target selector when alone.
  const selfSupport=p.skills.find(k=>k.supportTarget?.includes('単独なら自身'));
  if(selfSupport&&!b.enemies.some((u,i)=>i!==index&&u.hp>0)&&!e.buffs?.[selfSupport.stat]
      &&b.round>=(selfSupport.when?.fromRound??1)&&redesignAvailable(e,selfSupport,b.round))
    options=[...options,{skill:selfSupport,friend:index,friends:[index]}];
  let result=options.filter(o=>{
    const k=o.skill;
    if(k.releaseOf||k.supportFallback)return false;
    if(special?.reduction&&!k.basic&&k.name!==p.skills[0].name){
      if(s.shieldRemoved==null)return false;
      if(special.expireAfterSkill)return b.round>=2;
      return b.round>s.shieldRemoved;
    }
    return k.weight>0;
  }).flatMap(o=>o.skill.supportTarget?[supportFriends(data,b,index,o)].filter(Boolean):[o]);
  const fallback=options.find(o=>o.skill.supportFallback);
  if(fallback&&p.skills.some(k=>k.supportTarget)&&!result.some(o=>o.skill.supportTarget)){
    // The authored alternative is only available when the support action has no valid target.
    if(!p.skills.some(k=>k.supportTarget&&redesignAvailable(e,k,b.round)&&b.round>=(k.when?.fromRound??1)))return result;
    result.push({...fallback,skill:{...fallback.skill,weight:35}});
  }
  return result;
}
export function strongExpansionPrepared(e,skill,round,log){
  const s=state(e);
  if(skill.specialPrepare){s.specialUsed=true;s.pending={special:true,round};}
  else {s.pending={id:skill.id,round,buff:skill.prepareBuff};
    if(skill.prepareBuff){const {stat,rate}=skill.prepareBuff;e.buffs??={};if(!e.buffs[stat])e.buffs[stat]=[rate,3];else delete s.pending.buff;}}
  log(e.name+'は'+skill.name+'の構えを取った');
}
export function strongExpansionPerformed(e,skill,round,log){
  if(!profile(e)||!skill)return;
  const s=state(e),p=spec(e);
  if(skill.kind==='attack'){s.actions=(s.actions??0)+1;s.phaseActions=(s.phaseActions??0)+1;}
  if(s.pending&&round>s.pending.round){
    const released=s.pending.special
      ? skill.name===(s.pending.countered?p.weakSkill:p.strongSkill)
      : skill.releaseOf===s.pending.id;
    if(released)clearPending(e);
  }
  if(p?.expireAfterSkill===skill.name)shieldDown(e,round,log);
}

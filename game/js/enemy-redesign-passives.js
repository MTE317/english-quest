import {extraDObserveIsolation,extraDRecordReaction,extraDAdaptAllowed,extraDResonanceAllowed} from './enemy-redesign-boss-extra-d.js?v=enemy-redesign-runtime-3';
import {extraAReactionAllowed} from './enemy-redesign-boss-extra-a.js?v=enemy-redesign-runtime-3';
// Enemy-action redesign passive processing. Runtime state contains only JSON data;
// the battle engine owns RNG, damage/status settlement, and action boundaries.
import { passiveDefinitions, ordinaryPassiveAssignments, bossPassiveAssignments } from './enemy-redesign-passive-data.js?v=enemy-redesign-runtime-1';
export { passiveDefinitions };
const own = (e,id) => e.redesignPassives?.find(p => p.id === id);
const state = e => e.redesignPassiveState ??= {used:{},round:{},effects:{}};
const live = e => e?.hp > 0 && !e.statuses?.petrify && !e.fled && !e.redesignRetired;
const modifier = (e,k) => e.statuses?.[k];
const canAct = e => live(e) && !['sleep','freeze','petrify','stun','paralysis','confusion','charm'].some(id => modifier(e,id));
const clamp = (x,a,c) => Math.max(a,Math.min(c,x));
const ratio = e => e.hp/e.maxHp;
const used = (e,id) => e.redesignPassiveState?.used?.[id] ?? 0;
const last = (e,id) => e.redesignPassiveState?.round?.[id] ?? -Infinity;
const ready = (e,id,b,interval=1) => b.round-last(e,id)>=interval;
const aliveAtStart = e => e.redesignPassiveInitial === true && !e.redesignNoReward && !e.redesignDerived;
const affected = b => Boolean(b.enemies?.some(e=>e.redesignPassives?.length));
const actionId = b => [b.round,b.actionClock??0,b.enemyActionClock??0].join(':');
const hasBarrier = e=>e.buffs?.barrier?.[0]>0&&e.buffs.barrier[1]>0;
const DOT = ['poison','toxic','burn','bleed'];
function attach(enemy, assignments) {
  if(!assignments?.length) {delete enemy.redesignPassives; return false;}
  // metadata, no shared state or references to authored arrays
  enemy.redesignPassives=assignments.map(p=>{
    const passive=structuredClone({...passiveDefinitions[p.id],...p});
    if(p.id==='C08'&&p.basicOnly)passive.description='次の単体通常攻撃の与ダメージ＋20%';
    if(p.id==='E03'&&enemy.redesignBossPlacement==='E133')passive.description='自身が召喚した兵の物攻・魔攻＋10%';
    return passive;
  });
  return true;
}
export function assignOrdinaryPassives(enemy,star) {
  return attach(enemy,ordinaryPassiveAssignments[enemy.monsterId+'@'+star]);
}
export function assignBossPassives(enemy,placementId) {
  const key=placementId+'@'+enemy.monsterId;
  // A boss actor with zero assigned passives deliberately overrides ordinary.
  return Object.hasOwn(bossPassiveAssignments,key)?attach(enemy,bossPassiveAssignments[key]):false;
}
const note=(b,msg)=>{
  b.log??=[]; b.log.push(msg);
  if(b.log.length>40)b.log.splice(0,b.log.length-40);
};
function mark(b,e,id,{expiresRound,count,display=true}={}) {
  const p=own(e,id)??passiveDefinitions[id];
  if(!p)return;
  const seen=e.redesignPassiveSeen??=[];
  if(!seen.includes(id)) {
    seen.push(id);
    note(b,`${e.name}の${p.name}！ ${p.description}`);
  }
  if(display) {
    const states=e.redesignVisibleStates??=[];
    const index=states.findIndex(s=>s.id===id);
    const next={id,label:p.name,description:p.description,...(expiresRound==null?{}:{expiresRound}),...(count==null?{}:{count})};
    if(index<0)states.push(next);else states[index]=next;
  }
}
function hide(e,id) {if(e.redesignVisibleStates)e.redesignVisibleStates=e.redesignVisibleStates.filter(s=>s.id!==id);}
function spend(b,e,id,opts={}) {
  const s=state(e);s.used[id]=used(e,id)+1;s.round[id]=b.round;
  mark(b,e,id,{count:s.used[id],...opts});
}
function effect(b,e,id,opts={},turns=null) {
  state(e).effects[id]={...opts,...(turns==null?{}:{through:b.round+turns-1})};
  mark(b,e,id,{expiresRound:turns==null?undefined:b.round+turns-1});
}
function activeEffect(b,e,id) {
  const x=e.redesignPassiveState?.effects?.[id];
  return x&&(x.through==null||x.through>=b.round)?x:null;
}
function removeEffect(e,id){if(e.redesignPassiveState)delete state(e).effects[id];hide(e,id);}
function addBarrier(b,e,id,turns) {
  const amount=Math.max(1,Math.round(e.maxHp*.08));
  // Ordinary barrier timing is managed in battle.js. Use one source and keep
  // stronger existing barriers; do not multiply a second independent shield.
  const old=e.buffs?.barrier;
  e.buffs??={};
  if(!old||old[0]<amount)e.buffs.barrier=[amount,turns];
  else if(old[0]===amount)old[1]=Math.max(old[1],turns);
  spend(b,e,id,{expiresRound:b.round+turns,count:undefined});
}
export function initEnemyPassives(b) {
  if(!affected(b))return;
  extraDObserveIsolation(b);
  // Initial actors remain identifiable even after derived actors are appended.
  for(const [i,e] of b.enemies.entries()){
    e.redesignPassiveInitial=true;e.redesignPassiveInitialIndex=i;
    if(!e.redesignPassives?.length)continue;
    state(e);
    const p=own(e,'E08');
    if(p)state(e).initialPartners=b.enemies.filter(x=>x!==e&&(p.partnerIds??[p.partnerId]).includes(x.monsterId)).map(x=>b.enemies.indexOf(x));
    if(own(e,'A02')) addBarrier(b,e,'A02',2);
    if(own(e,'K35'))state(e).pressure=0;
    if(own(e,'K42'))state(e).lamps=0;
  }
}
const sameType=(x,y)=>(x.types??[]).some(t=>(y.types??[]).includes(t));
function sameTypeCount(b,e){return Math.min(2,b.enemies.filter(x=>x!==e&&live(x)&&sameType(e,x)).length);}
function enemyFriends(b,e){return b.enemies.filter(x=>x!==e&&live(x));}
const commandRecipient=(b,owner,recipient)=>recipient!==owner&&live(recipient)&&
  (owner.redesignBossPlacement==='E133' ? recipient.redesignSummoner===b.enemies.indexOf(owner)&&recipient.redesignSummonEffect==='soldier' :
    !recipient.redesignDerived&&recipient.redesignSummoner==null);
const isAttackStat=k=>['str','mag'].includes(k);
const isDefenseStat=k=>['def','res'].includes(k);
export function passiveStat(b,e,key) {
  let buff=0,debuff=0;
  if(!e||!affected(b))return {buff,debuff};
  // Distinct effects using the same stat never stack with one another. The engine
  // also takes max with existing stat buffs/debuffs for this generation.
  const good=v=>{buff=Math.max(buff,v);};const bad=v=>{debuff=Math.max(debuff,v);};
  const d1=activeEffect(b,e,'D01');
  if(d1){if(d1.stat===key)good(.15);if(key==='def')bad(.10);}
  if(activeEffect(b,e,'D04')){if(key==='def')bad(.25);if(key==='spd')good(.15);}
  if(activeEffect(b,e,'D05')&&isDefenseStat(key))bad(.20);
  if(activeEffect(b,e,'D06')){if(isAttackStat(key))good(.15);if(key==='spd')good(.10);}
  if(activeEffect(b,e,'D08')&&isAttackStat(key))good(.20);
  if(activeEffect(b,e,'C01')&&isAttackStat(key))good(.10);
  if(own(e,'C02')&&key==='str'&&(modifier(e,'poison')||modifier(e,'toxic')))good(.20);
  if(own(e,'C03')&&key==='mag'&&modifier(e,'burn'))good(.20);
  if(own(e,'C05')&&key==='str'&&modifier(e,'silence'))good(.20);
  if(own(e,'C06')&&key==='mag'&&modifier(e,'seal'))good(.20);
  if(own(e,'C07')&&key==='def'&&modifier(e,'bind'))good(.15);
  if(activeEffect(b,e,'C09')&&key==='def')bad(.15);
  if(own(e,'E01')&&key==='str')good(.08*sameTypeCount(b,e));
  if(own(e,'E02')&&isDefenseStat(key))good(.06*sameTypeCount(b,e));
  if(isAttackStat(key)&&b.enemies.some((x,index)=>x!==e&&live(x)&&own(x,'E03')&&
    (x.redesignBossPlacement==='E133' ? e.redesignSummoner===index&&e.redesignSummonEffect==='soldier' :
      !e.redesignDerived&&e.redesignSummoner==null)))good(.10);
  if(own(e,'E04')&&isAttackStat(key))good(.10*Math.min(2,e.redesignPassiveState?.avenged?.length??0));
  if(activeEffect(b,e,'E08')&&isDefenseStat(key))bad(.20);
  if(activeEffect(b,e,'F01')&&isAttackStat(key))good(.15);
  if(activeEffect(b,e,'K50')&&key==='def')bad(.25);
  if(activeEffect(b,e,'K60')){if(key==='def')bad(.20);if(key==='str')good(.10);}
  if(activeEffect(b,e,'K68')&&key==='def')bad(.25);
  return {buff,debuff};
}
// Restrict C05's exceptional buff to the authored fallback where necessary.
// The caller may use this via the normal attack multiplier rather than the stat
// hook where a placement author specified one particular fallback attack.
export function passiveAttackMultiplier(b,e,skill,{targetHp,targetMaxHp,extra=false}={}) {
  if(!e?.redesignPassives?.length)return 1;
  let bonus=0;
  const basic=Boolean(skill?.basic), single=skill?.targets===1;
  if(basic&&!used(e,'A01')&&own(e,'A01')){
    spend(b,e,'A01',{display:false});bonus=Math.max(bonus,.12);
  }
  if(basic&&single&&own(e,'A06')&&ready(e,'A06',b)&&targetMaxHp>0&&targetHp/targetMaxHp<=.30){
    spend(b,e,'A06',{display:false});bonus=Math.max(bonus,.15);
  }
  const rage=activeEffect(b,e,'C08');
  if(rage&&['attack','charge'].includes(skill?.kind)&&(!own(e,'C08')?.basicOnly||basic&&single)){
    removeEffect(e,'C08');bonus=Math.max(bonus,.20);
  }
  const resonance=own(e,'E05');
  if(resonance&&extraDResonanceAllowed(b,e)&&skill?.name===resonance.skillName&&!skill.effect?.powerIfHitTargetHasAny&&ready(e,'E05',b)&&
     b.enemies.some(x=>x!==e&&x.monsterId===resonance.partnerId&&canAct(x))){
    spend(b,e,'E05',{display:false});bonus=Math.max(bonus,.20);
  }
  if(activeEffect(b,e,'E07')&&skill?.name===own(e,'E07')?.skillName&&single){
    extraDRecordReaction(b,e,'E07');removeEffect(e,'E07');bonus=Math.max(bonus,.25);
  }
  const k35=own(e,'K35'),s=state(e);
  if(k35&&skill?.name==='暗海の圧潰'&&s.pressureCanceled)return 1;
  if(own(e,'K41')&&skill?.name==='雷角の震天'&&s.discharged)bonus=Math.max(bonus,0);
  if(own(e,'K62')&&skill?.basic&&s.empoweredRound===b.round&&!s.empoweredSpent&&skill.magic){s.empoweredSpent=true;bonus=Math.max(bonus,.25);}
  const factor=own(e,'K41')&&skill?.name==='雷角の震天'&&s.discharged?.dueRound===b.round ? .72/1.22 :
    own(e,'K42')&&skill?.name==='星泉の光雨'&&s.lamps===1 ? .75:1;
  return (1+bonus)*(extra ? .60 : 1)*factor;
}
// Some mechanics alter authored skill eligibility, priority, or targets.
export function passiveEnemyPriority(b,e,skill){
  if(!e?.redesignPassives?.length)return undefined;
  const s=state(e);
  if(activeEffect(b,e,'E07')&&skill.name===own(e,'E07')?.skillName)return 1;
  if(own(e,'K128')&&skill.name==='暁天の突進'&&!s.dashDone&&(s.dashReady||b.round>=3))return 1;
  if(own(e,'K35')&&skill.name==='暗海の圧潰'&&s.pressure===2&&!s.pressureCanceled)return 1;
  if(own(e,'K42')&&skill.name==='星泉の光雨'&&s.lamps===2&&!s.lightRainDone)return 1;
  if(own(e,'K39')&&skill.name==='星爪の光陣'&&s.footprint?.round===b.round)return 1;
  if(own(e,'K41')&&skill.name==='雷角の震天'&&s.chargeDueRound===b.round)return 1;
  if(own(e,'K61')&&s.memoShots>0&&skill.basic&&skill.magic)return 1;
  if(own(e,'K115')&&s.marginReady&&skill.name==='万象の終章')return 1;
  return undefined;
}
// A prepared passive may own the next legal slot. It must not bypass MP,
// status and selected target checks: only choose from validated candidates.
export function passiveForcedChoice(b,e,options) {
  if(!e?.redesignPassives?.length)return null;
  const s=state(e);
  const find=(predicate)=>{const found=options.find(o=>predicate(o.skill));return found?[found]:null;};
  if(own(e,'K61')&&s.memoShots>0)return find(skill=>skill.basic&&skill.magic);
  if(own(e,'K62')&&s.empoweredRound===b.round&&!s.empoweredSpent)return find(skill=>skill.basic&&skill.magic);
  if(own(e,'K35')&&s.pressure===2&&!s.pressureCanceled&&!s.pressureUsed)return find(skill=>skill.name==='暗海の圧潰');
  if(own(e,'K42')&&s.lamps===2&&!s.lightRainDone)return find(skill=>skill.name==='星泉の光雨');
  if(own(e,'K41')&&s.chargeDueRound===b.round)return find(skill=>skill.name==='雷角の震天');
  if(own(e,'K115')&&s.marginReady)return find(skill=>skill.name==='万象の終章');
  if(own(e,'K128')&&!s.dashDone&&(s.dashReady||b.round>=3))return find(skill=>skill.name==='暁天の突進');
  return null;
}
export function passiveEnemyActionBlocked(b,e) {
  if(own(e,'K62')&&state(e).empoweredRound===b.round)state(e).empoweredSpent=true;
}
export function passiveEnemySkillAllowed(b,e,skill,targets) {
  if(!e?.redesignPassives?.length)return true;
  const s=state(e);
  if(own(e,'D01')&&last(e,'D01')===b.round&&skill.name==='根の波')return false;
  if(own(e,'K35')&&skill.name==='暗海の圧潰')return s.pressure===2&&!s.pressureCanceled&&!s.pressureUsed;
  if(own(e,'K42')&&skill.name==='星泉の光雨')return s.lamps===2&&!s.lightRainDone;
  if(own(e,'K39')&&skill.name==='星爪の光陣')return s.footprint?.round===b.round&&!modifier(e,'bind')&&
    (s.footprint.companions??[]).every(i=>live(b.enemies[i]))&&
    (!targets||targets.includes(s.footprint.target));
  if(own(e,'K41')&&skill.name==='雷角の震天')return s.chargeDueRound===b.round;
  if(own(e,'K60')&&skill.name==='決戦の構え')return !activeEffect(b,e,'K60');
  if(own(e,'K60')&&skill.name==='封骸の破壊拳')return used(e,'K60')>0?!activeEffect(b,e,'K60'):ratio(e)<.5;
  if(own(e,'K61')&&s.memoShots>0&&/決戦/.test(skill.name))return false;
  if(own(e,'K128')&&skill.name==='暁天の突進'&&!s.dashDone)return Boolean(s.dashReady||b.round>=3);
  if(own(e,'K128')&&skill.name==='日輪の裁き')return Boolean(s.dashDone);
  if(own(e,'K128')&&skill.name==='光の蹄'&&e.redesignCharge)return false;
  if(own(e,'K115')&&skill.name==='万象の終章')return Boolean(s.marginReady);
  return true;
}
export function passiveEnemySkillVariant(b,e,skill,{resolving=false}={}) {
  if(!e?.redesignPassives?.length)return skill;
  const s=state(e);
  if(own(e,'K35')&&resolving&&skill.name==='暗海の圧潰'&&s.pressureCanceled)
    return e.skillProfile?.skills.find(x=>x.basic)??skill;
  if(own(e,'K42')&&resolving&&skill.name==='星泉の光雨'&&s.lamps===0)return {...skill,targets:1};
  if(own(e,'K61')&&s.memoShots>0&&skill.basic&&skill.magic)return {...skill,element:s.memoElement??'none',targets:1,power:.85};
  if(own(e,'K62')&&skill.name==='虚無の零衝')return {...skill,kind:'passiveWait',targets:'self'};
  if(own(e,'K115')&&skill.name==='万象の終章')return {...skill,kind:'passiveWait',targets:'self'};
  return skill;
}
export function passiveEnemyTarget(b,e,skill){
  const s=e.redesignPassiveState;
  return own(e,'K39')&&skill?.name==='星爪の光陣'?s?.footprint?.target:undefined;
}
export function passiveExtraSlot(b,e) {
  return own(e,'D07')&&state(e).extraRound===b.round&&(e.actionCount??1)<3;
}
export function passiveActionCount(b,e){
  return own(e,'K62')&&state(e).emptyRound===b.round?2:(e.actionCount??1)+Number(Boolean(passiveExtraSlot(b,e)));
}
export function passiveSlotSkill(b,e,skill,{extra=false,slot}={}){
  if(extra&&passiveExtraSlot(b,e)){
    const base=e.skillProfile?.skills.find(x=>x.basic);
    if(base)return {...base,targets:1,passiveExtra:true};
  }
  if(own(e,'K62')&&state(e).emptyRound===b.round&&slot===2){
    return {id:e.monsterId+'_K62_wait',name:'虚無の零衝',kind:'passiveWait',targets:'self',mp:0,cooldown:0,basic:false,magic:false,type:'physical',weight:0};
  }
  return skill;
}
export function passiveEnemyEvaded(b,e){
  if(own(e,'K128')&&!modifier(e,'bind')&&!state(e).dashReady&&!state(e).dashDone){
    state(e).dashReady=true;mark(b,e,'K128');
  }
}
export function passiveAfterEnemySkill(b,e,skill,{hitTargets=[],dealt=0,magic=Boolean(skill?.magic),resolving=false}={}){
  if(!skill||!e.redesignPassives?.length)return;
  const s=state(e),name=skill.name;
  if(own(e,'K39')&&name==='星爪'&&hitTargets.length&&!used(e,'K39')){
    spend(b,e,'K39',{expiresRound:b.round+1});s.footprint={target:hitTargets[0],round:b.round+1,companions:enemyFriends(b,e).map(x=>b.enemies.indexOf(x))};
  }
  if(own(e,'K39')&&name==='星爪の光陣'){delete s.footprint;hide(e,'K39');}
  if(own(e,'K41')&&name==='雷角突き'&&hitTargets.length&&!s.chargeDueRound){
    s.chargeDueRound=b.round+1;mark(b,e,'K41');
  }
  if(own(e,'K41')&&name==='雷角の震天'){
    delete s.chargeDueRound;delete s.discharged;hide(e,'K41');
  }
  if(own(e,'K42')&&name==='光弾'&&!e.redesignCharge&&ready(e,'K42',b)&&!s.lightRainDone){
    spend(b,e,'K42',{display:false});s.lamps=Math.min(2,s.lamps+1);
  }
  if(own(e,'K42')&&name==='星泉の光雨'&&resolving){s.lightRainDone=true;s.lamps=0;hide(e,'K42');}
  if(own(e,'K35')&&name==='暗海の圧潰'&&resolving){s.pressureUsed=true;s.pressure=0;hide(e,'K35');}
  if(own(e,'K50')&&ratio(e)<=.4&&/決戦/.test(name))effect(b,e,'K50');
  if(own(e,'K61')&&s.memoShots>0&&skill.basic&&magic){s.memoShots--;if(!s.memoShots)hide(e,'K61');}
  if(own(e,'K62')&&name==='虚無の零衝'){s.empoweredRound=b.round+1;mark(b,e,'K62',{expiresRound:b.round+1});}
  if(own(e,'K68')&&/震天撃/.test(name)&&resolving)effect(b,e,'K68');
  else if(own(e,'K68')&&name==='武王の鉄拳')removeEffect(e,'K68');
  if(own(e,'K115')&&name==='万象の終章'&&s.marginReady){
    s.marginReady=false;effect(b,e,'K115',{exposed:true});
  }
  if(own(e,'K125')&&(name==='黒翼の嵐'||name==='漆黒の咆哮'))
    effect(b,e,'K125',{magic:name==='漆黒の咆哮',endBeforeRound:b.round+1});
  if(own(e,'K128')&&name==='暁天の突進'&&!s.dashDone){
    s.dashDone=true;s.dashReady=false;s.evadeThrough=b.round+1;s.savedEvasion=e.evasion;e.evasion=0;mark(b,e,'K128',{expiresRound:s.evadeThrough});
  }
}
export function passiveEvasion(b,e,original){
  return own(e,'K128')&&(state(e).evadeThrough??-1)>=b.round?0:original;
}
// Direct defense factors do not consume resources or mutate state. Only a
// settled hit can use B08 / K115; previews therefore cannot exhaust them.
export function passiveDamageFactor(b,e,{magic=false,element,elements=[],components,direct=true}={}) {
  if(!direct||!e?.redesignPassives?.length)return 1;
  let cut=0;
  if(own(e,'A04')&&!used(e,'A04')&&ratio(e)>.70&&!magic)cut=Math.max(cut,.15);
  if(own(e,'A05')&&(e.mp??0)>=e.maxMp*.5&&magic)cut=Math.max(cut,.15);
  if(activeEffect(b,e,'D02'))cut=Math.max(cut,.20);
  const adap=extraDAdaptAllowed(b,e)?activeEffect(b,e,'B08'):null;
  const margin=activeEffect(b,e,'K115');
  const els=element?[element]:elements;
  const total=components?Object.values(components).reduce((a,v)=>a+Math.max(0,v),0):0;
  const matchRate=x=>element?Number(element===x):total>0?Math.max(0,components[x]??0)/total:
    els.length?els.filter(v=>v===x).length/els.length:0;
  if(adap?.element)cut=Math.max(cut,.25*matchRate(adap.element));
  if(margin?.element)cut=Math.max(cut,.25*matchRate(margin.element));
  if(activeEffect(b,e,'K125')?.magic===magic)cut=Math.max(cut,.20);
  return (1-cut)*(margin?.exposed?1.10:1);
}
export function passiveLimitLethal(b,e,damage,{direct=true}={}) {
  if(!direct||!own(e,'D03')||damage<e.hp)return damage;
  const s=state(e),clock=actionId(b);
  if(!used(e,'D03')){spend(b,e,'D03',{display:false});s.endureAction=clock;}
  return s.endureAction===clock?Math.max(0,e.hp-1):damage;
}
export function passiveBeforeRound(b) {
  extraDObserveIsolation(b);
  if(!affected(b))return;
  for(const e of b.enemies){
    if(!live(e)||!e.redesignPassiveState)continue;
    const s=state(e);
    for(const [id,x] of Object.entries(s.effects))if(x.through!=null&&x.through<b.round)removeEffect(e,id);
    if(e.redesignVisibleStates)e.redesignVisibleStates=e.redesignVisibleStates.filter(x=>x.expiresRound==null||x.expiresRound>=b.round);
    if(!hasBarrier(e)){hide(e,'A02');hide(e,'B07');}
    if(own(e,'D05')&&b.round>=3&&!used(e,'D05')){spend(b,e,'D05',{display:false});effect(b,e,'D05');}
    if(own(e,'D06')&&b.round>=4&&!used(e,'D06')){spend(b,e,'D06',{display:false});effect(b,e,'D06');}
    if(own(e,'A04')&&!used(e,'A04')&&ratio(e)<=.70){s.used.A04=1;hide(e,'A04');}
    if(s.footprint&&s.footprint.round<b.round)delete s.footprint;
    if(s.chargeDueRound!=null&&s.chargeDueRound<b.round){delete s.chargeDueRound;delete s.discharged;}
    if(s.evadeThrough!=null&&s.evadeThrough<b.round){if(s.savedEvasion!==undefined)e.evasion=s.savedEvasion;delete s.savedEvasion;delete s.evadeThrough;hide(e,'K128');}
  }
}
export function passiveBeforeEnemyAction(b,e,{recoverEnemy=(enemy,amount)=>enemy.hp+=amount}={}) {
  if(!live(e)||!e.redesignPassives?.length)return;
  const s=state(e);
  if(s.firstActionRound===b.round)return;
  s.firstActionRound=b.round;
  if(own(e,'A03')&&used(e,'A03')<3&&e.hp<e.maxHp&&!modifier(e,'curse')){
    const amount=Math.min(e.maxHp-e.hp,Math.round(e.maxHp*.03));
    if(amount>0){const before=e.hp;recoverEnemy(e,amount);if(e.hp>before)spend(b,e,'A03',{display:false});}
  }
  if(own(e,'C09')&&s.shed?.round<=b.round){
    const id=s.shed.id;delete s.shed;
    if(modifier(e,id))delete e.statuses[id];
    effect(b,e,'C09',{},2);
  }
  if(activeEffect(b,e,'K125')?.endBeforeRound<=b.round)removeEffect(e,'K125');
}
export function passiveEndRound(b) {
  if(!affected(b))return;
  for(const e of b.enemies){
    if(!live(e)||!e.redesignPassives?.length)continue;
    const s=state(e);
    if(own(e,'K35')&&!s.pressureUsed&&!s.pressureCanceled&&s.pressureTick!==b.round){
      s.pressureTick=b.round;s.pressure=clamp((s.pressure??0)+(s.lightHitRound===b.round||modifier(e,'burn')?-1:1),0,2);
      if(s.pressure===2)mark(b,e,'K35');
    }
  }
}
export function passiveBeforeStatusChance(b,e,id,rate){
  const p=activeEffect(b,e,'C10');
  return p?.status===id&&rate>0 ? rate*.5:rate;
}
export function passiveStatusAttempted(b,e,id,rate){
  if(rate>0&&activeEffect(b,e,'C10')?.status===id)removeEffect(e,'C10');
}
export function passiveStatusApplied(b,e,id) {
  if(!e?.redesignPassives?.length)return;
  if(own(e,'C01')&&!used(e,'C01')){spend(b,e,'C01',{display:false});effect(b,e,'C01',{},2);}
  if(own(e,'C09')&&!used(e,'C09')&&DOT.includes(id)){
    spend(b,e,'C09',{expiresRound:b.round+1});state(e).shed={id,round:b.round+1};
  }
  if(own(e,'K60')&&id==='bleed'&&!used(e,'K60')){spend(b,e,'K60',{display:false});effect(b,e,'K60',{},2);}
  for(const [pid,status] of [['C02','poison'],['C02','toxic'],['C03','burn'],['C04','bleed'],['C05','silence'],['C06','seal'],['C07','bind']])
    if(id===status&&own(e,pid))mark(b,e,pid);
}
export function passiveStatusEnded(b,e,id,{natural=false}={}){
  if(!e?.redesignPassives?.length)return;
  if(own(e,'C08')&&['sleep','freeze'].includes(id)&&!used(e,'C08')&&live(e)){
    spend(b,e,'C08',{display:false});effect(b,e,'C08',{},2);
  }
  if(own(e,'C10')?.statuses?.includes(id)&&natural&&!used(e,'C10')&&!e.boss){
    spend(b,e,'C10',{display:false});effect(b,e,'C10',{status:id},2);
  }
  for(const [pid,list] of [['C02',['poison','toxic']],['C03',['burn']],['C04',['bleed']],['C05',['silence']],['C06',['seal']],['C07',['bind']]])
    if(list.includes(id)&&!list.some(x=>modifier(e,x)))hide(e,pid);
}
export function passiveCoverTarget(b,target) {
  if(!affected(b)||!live(b.enemies[target])||ratio(b.enemies[target])>.30)return -1;
  const index=b.enemies.findIndex((e,i)=>i!==target&&own(e,'E06')&&canAct(e)&&used(e,'E06')<2&&ready(e,'E06',b)&&
    !e.redesignPassives.some(p=>p.id==='G02'||p.id==='G03'||p.id==='G04'));
  if(index<0)return -1;
  const p=b.enemies[index];spend(b,p,'E06',{display:false});state(p).coverAction=actionId(b);
  return index;
}
export function passiveCoverFactor(b,e){
  return e.redesignPassiveState?.coverAction===actionId(b) ? .8 : 1;
}
export function passiveCovered(b,e,{target}={}){
  const p=own(e,'E07');
  if(!p||p.coverTargetId&&b.enemies[target??e.redesignCoveredTarget]?.monsterId!==p.coverTargetId)return;
  effect(b,e,'E07',{},2);
}
export function passiveEnemyAttackHit(b,e,skill,dealt,{recoverEnemy=(x,n)=>x.hp+=n}={}){
  if(!own(e,'C04')||!skill?.basic||!modifier(e,'bleed')||dealt<=0||!live(e)||modifier(e,'curse')||
     used(e,'C04')>=3||!ready(e,'C04',b))return;
  const n=Math.min(Math.round(dealt*.12),Math.round(e.maxHp*.03),e.maxHp-e.hp);
  if(n>0){const before=e.hp;recoverEnemy(e,n);if(e.hp>before)spend(b,e,'C04',{display:false});}
}
export function passiveTrackHit(b,e,{actor,dealt=0,magic=false,elements=[],components,direct=true,covered=false,coverTarget,landed=true,primary=true,mainTarget=false}={}){
  if(!affected(b)||!landed)return;
  if(covered&&dealt>0)passiveCovered(b,e,{target:coverTarget});
  if(!direct||actor==null)return;
  b.enemyPassiveHits??=[];
  b.enemyPassiveHits.push({index:b.enemies.indexOf(e),actor,dealt,magic,elements:[...elements],...(components?{components:{...components}}:{}),primary,mainTarget});
}
// Deferred reactions operate on actual HP losses and apply at most one
// returning attack/ailment per player action. The engine supplies ordinary
// mitigation and status-resistance callbacks (not direct raw state mutation).
function hitSummary(hits) {
  const dealt=hits.reduce((n,h)=>n+h.dealt,0);
  const primary=hits.find(h=>h.primary&&h.dealt>0)??hits.find(h=>h.dealt>0)??hits[0];
  const components=new Map();
  for(const h of hits){
    if(!(h.dealt>0))continue;
    if(h.components){
      const sum=Object.values(h.components).reduce((a,n)=>a+n,0);
      if(sum>0)for(const [el,n] of Object.entries(h.components))if(n>0)components.set(el,(components.get(el)??0)+h.dealt*n/sum);
    }else for(const el of h.elements)components.set(el,(components.get(el)??0)+h.dealt/Math.max(1,h.elements.length));
  }
  const ranked=[...components.entries()].sort((a,c)=>c[1]-a[1]);
  return {dealt,primary,components,elements:new Set(hits.flatMap(h=>h.elements)),
    top:ranked.find(([el])=>el!=='none')?.[0],topWithNone:ranked[0]?.[0]};
}
function threshold(b,e,hits){
  if(!e.redesignPassives?.length||!live(e))return;
  const s=state(e),r=ratio(e),summary=hitSummary(hits);
  const {dealt,primary,top,elements}=summary;
  if(!hasBarrier(e)){hide(e,'A02');hide(e,'B07');}
  if(own(e,'A04')&&r<=.70&&!used(e,'A04')){s.used.A04=1;hide(e,'A04');}
  if(own(e,'D01')&&r<=.5&&!used(e,'D01')){spend(b,e,'D01',{display:false});effect(b,e,'D01',{stat:own(e,'D01').stat??(e.mag>e.str?'mag':'str')},3);}
  if(own(e,'D02')&&r<=.30&&!used(e,'D02')){spend(b,e,'D02',{display:false});effect(b,e,'D02',{},2);}
  if(own(e,'D04')&&r<=.60&&!used(e,'D04')){spend(b,e,'D04',{display:false});effect(b,e,'D04');}
  if(own(e,'D07')&&r<=.30&&!used(e,'D07')&&(e.actionCount??1)<3){spend(b,e,'D07',{expiresRound:b.round+1});s.extraRound=b.round+1;}
  if(own(e,'D08')&&!enemyFriends(b,e).length&&b.enemies.filter(aliveAtStart).length>1&&!used(e,'D08')){spend(b,e,'D08',{display:false});effect(b,e,'D08',{},2);}
  if(own(e,'E08')&&s.initialPartners?.length&&s.initialPartners.every(i=>!live(b.enemies[i]))&&!used(e,'E08')){
    spend(b,e,'E08',{display:false});effect(b,e,'E08');
  }
  if(own(e,'E01')&&sameTypeCount(b,e)>0)mark(b,e,'E01');else hide(e,'E01');
  if(own(e,'E02')&&sameTypeCount(b,e)>0)mark(b,e,'E02');else hide(e,'E02');
  if(own(e,'E03')&&b.enemies.some(x=>commandRecipient(b,e,x)))mark(b,e,'E03');else hide(e,'E03');
  if(own(e,'A05')&&e.mp>=e.maxMp*.5&&primary?.magic&&dealt>0)mark(b,e,'A05');
  if(own(e,'A05')&&e.mp<e.maxMp*.5)hide(e,'A05');
  if(own(e,'A04')&&!used(e,'A04')&&primary&&!primary.magic&&dealt>0)mark(b,e,'A04');
  if(own(e,'B07')&&!used(e,'B07')&&dealt>=e.maxHp*.25)addBarrier(b,e,'B07',2);
  const prior=activeEffect(b,e,'B08');
  if(prior&&elements.has(prior.element))removeEffect(e,'B08');
  if(own(e,'B08')&&extraDAdaptAllowed(b,e)&&top&&ready(e,'B08',b)){spend(b,e,'B08');effect(b,e,'B08',{element:top},2);}
  if(own(e,'K35')&&dealt>0&&elements.has('light')){
    s.lightHitRound=b.round;
    if(e.redesignCharge?.skill?.name==='暗海の圧潰'){s.pressure=0;s.pressureCanceled=true;}
  }
  if(own(e,'K41')&&s.chargeDueRound!=null&&dealt>0&&elements.has('earth'))s.discharged={dueRound:s.chargeDueRound};
  if(own(e,'K42')&&dealt>0&&elements.has('dark'))s.lamps=Math.max(0,(s.lamps??0)-1);
  const directPrimary=hitSummary(hits.filter(h=>h.primary));
  if(own(e,'K61')&&directPrimary.dealt>0)s.lastElement=directPrimary.topWithNone??'none';
  if(own(e,'K61')&&r<=.50&&!used(e,'K61')){spend(b,e,'K61',{display:false});s.memoElement=s.lastElement??'none';s.memoShots=2;}
  if(own(e,'K62')&&r<=.60&&!used(e,'K62')){spend(b,e,'K62',{expiresRound:b.round+2});s.emptyRound=b.round+1;}
  if(dealt>0&&hits.some(h=>h.dealt>0&&!h.magic)){
    if(own(e,'K50'))removeEffect(e,'K50');
    if(own(e,'K68'))removeEffect(e,'K68');
  }
  if(own(e,'K115')&&directPrimary.dealt>0){
    const prev=activeEffect(b,e,'K115');
    if(prev?.exposed){removeEffect(e,'K115');delete s.lastMargin;return;}
    if(directPrimary.topWithNone==='none'||!directPrimary.top)return;
    const top=directPrimary.top;
    if(prev?.element===top){removeEffect(e,'K115');s.marginReady=true;mark(b,e,'K115');return;}
    if(prev||s.marginReady||used(e,'K115')>=2)return;
    if(s.lastMargin===top&&ready(e,'K115',b)){
      spend(b,e,'K115',{display:false});effect(b,e,'K115',{element:top});delete s.lastMargin;
    }else s.lastMargin=top;
  }
}
const statusReaction={B02:['poison',.30,1],B03:['burn',.25,1],B04:['paralysis',.15,2]};
function responseCandidates(b,game,e,hits) {
  if(!e.redesignPassives?.length||!live(e)||!hits.length)return [];
  const out=[];
  const total=hitSummary(hits);
  const actor=total.primary?.actor;
  if(actor==null||!(game.party[actor]?.hp>0))return [];
  const physical=hits.filter(h=>!h.magic).reduce((n,h)=>n+h.dealt,0);
  const magical=hits.filter(h=>h.magic).reduce((n,h)=>n+h.dealt,0);
  if(physical>0){
    for(const [id,[status,rate,interval]] of Object.entries(statusReaction))if(own(e,id)&&extraAReactionAllowed(e,id)&&ready(e,id,b,interval)&&!game.allyStatuses?.[actor]?.[status]&&
      !b.allies?.[actor]?.statuses?.[status]&&!(status==='poison'&&b.allies?.[actor]?.statuses?.toxic))
      out.push({actor,e,id,priority:1,status,rate});
    if(own(e,'B01')&&ready(e,'B01',b))out.push({actor,e,id:'B01',priority:2,damage:physical*.10});
  }
  if(canAct(e)&&!b.enemies.some(x=>x.redesignCharge?.round===b.round)&&!activeEffect(b,e,'K68')){
    if(physical>0&&own(e,'B05')&&ready(e,'B05',b)&&!modifier(e,'seal'))out.push({actor,e,id:'B05',priority:2,magic:false,power:.55});
    if(magical>0&&own(e,'B06')&&ready(e,'B06',b)&&!modifier(e,'silence'))out.push({actor,e,id:'B06',priority:2,magic:true,power:.50});
  }
  return out.map(option=>({...option,mainTarget:hits.some(h=>h.mainTarget&&h.dealt>0)}));
}
function deathEffects(b,game,e,hits,ctx,deadIndex){
  // Do not emit events for summoned/replaced actors and non-death departures.
  if(e.hp>0||!aliveAtStart(e)||e.fled||e.redesignRetired||e.redesignPassiveDeath)return;
  e.redesignPassiveDeath=true;
  const actor=hitSummary(hits).primary?.actor;
  if(own(e,'F01')){
    const friend=enemyFriends(b,e).sort((x,y)=>ratio(x)-ratio(y))[0];
    if(friend){spend(b,e,'F01',{display:false});effect(b,friend,'F01',{},2);}
  }
  if(own(e,'F02')&&actor!=null&&game.party[actor]?.hp>0){
    spend(b,e,'F02',{display:false});ctx.statusPlayer?.(actor,'blind',.30,e);
  }
  if(own(e,'F03')){
    extraDRecordReaction(b,e,'F03');
    spend(b,e,'F03',{display:false});
    for(const [i,m] of game.party.entries())if(m.hp>0&&!b.allies?.[i]?.statuses?.petrify)
      ctx.counterPlayer?.(i,e,true,.25,{element:'fire',maxShare:.08,death:true});
  }
  for(const friend of enemyFriends(b,e))if(own(friend,'E04')){
    const s=state(friend);s.avenged??=[];
    if(s.avenged.length<2&&!s.avenged.includes(deadIndex)){
      s.avenged.push(deadIndex);mark(b,friend,'E04',{count:s.avenged.length});
    }
  }
}
export function passiveEndAction(b,game,ctx={}){
  if(!affected(b))return;
  const hits=b.enemyPassiveHits??[];
  delete b.enemyPassiveHits;
  extraDObserveIsolation(b);
  // Action boundary includes dual attacks, multihits, and associated follow-up.
  // A dead actor cannot counter. Reflection has higher priority; the special
  // rules may explicitly indicate that it already returned this action.
  const options=b.enemies.flatMap((e,index)=>responseCandidates(b,game,e,hits.filter(h=>h.index===index)));
  const pick=options.sort((x,y)=>x.priority-y.priority||Number(y.mainTarget)-Number(x.mainTarget)||b.enemies.indexOf(x.e)-b.enemies.indexOf(y.e))[0];
  if(pick&&!ctx.reflected&&(!b.enemies.some(e=>e.star===1)||b.enemyPassiveResponseRound!==b.round)){
    b.enemyPassiveResponseRound=b.round;
    spend(b,pick.e,pick.id,{display:false});
    if(pick.status)ctx.statusPlayer?.(pick.actor,pick.status,pick.rate,pick.e);
    else if(pick.damage!=null){
      const max=ctx.maxPlayerHp?.(pick.actor)??ctx.maxHp?.(pick.actor)??game.party[pick.actor].maxHp??game.party[pick.actor].hp;
      ctx.damagePlayer?.(pick.actor,Math.min(Math.round(pick.damage),Math.floor(max*.05)),pick.e);
    }else ctx.counterPlayer?.(pick.actor,pick.e,pick.magic,pick.power,{reaction:true});
  }
  // Apply threshold changes only after the whole player/monster action.
  for(const [index,e] of b.enemies.entries()){threshold(b,e,hits.filter(h=>h.index===index));if(e.redesignPassiveState){delete e.redesignPassiveState.endureAction;delete e.redesignPassiveState.coverAction;}}
  // Special transitions and resurrection settle before invoking this hook.
  for(const [index,e] of b.enemies.entries())deathEffects(b,game,e,hits.filter(h=>h.index===index),ctx,index);
  // Avenging/partner departure effects take effect even if an ally fell from DOT.
  for(const e of b.enemies)if(live(e)&&own(e,'E08')&&state(e).initialPartners?.length&&state(e).initialPartners.every(i=>!live(b.enemies[i]))&&!used(e,'E08')){
    spend(b,e,'E08',{display:false});effect(b,e,'E08');
  }
}

// Verification-only warrior batch. Candidate IDs never alias saved live skills.
import assert from 'node:assert/strict';
import {STAGE7_GENERATION} from './runtime.mjs';
import {createWaterAttackLab, resolveWaterAttackLab} from './water-attack-skill-lab.mjs';
const rx = (text, pattern) => {
  const result = pattern.exec(text);
  assert(result, `Unexpected authored Warrior effect: ${text}`);
  return result.slice(1).map(Number);
};
const plain = text => {assert.equal(text,'基本攻撃／追加効果なし');return {};};
const debuff = (k, pattern) => text => {
  const [value,rate,turns] = rx(text,pattern);
  return {rules:{attack_after:{debuff:{[k]:value/100},rate:rate/100,turns}}};
};
const condition = (when, extra={}) => text => {
  const [value]=rx(text,/^武器ダメージ\+(\d+(?:\.\d+)?)%$/);
  return {rules:{condition_damage:[{when,scope:'weapon',rate:value/100,...extra}]}};
};
const contracts = {
  A01: {kind:'attack',target:'敵単体',apply:plain},
  A02: {kind:'attack',target:'敵最大4体',tgt:'all',limit:4,apply:plain},
  A03: {kind:'attack',target:'敵単体',apply:debuff('def',/^DEF低下(\d+)%（基礎付与率(\d+)%）（(\d+)対象行動）$/)},
  A04: {kind:'attack',target:'敵単体',apply:debuff('str',/^STR低下(\d+)%（基礎付与率(\d+)%）（(\d+)対象行動）$/)},
  A05: {kind:'attack',target:'敵単体',apply(text) {
    const [rate,turns]=rx(text,/^出血（基礎付与率(\d+)%）（(\d+)対象行動）$/);
    return {st:['bleed',rate/100],status_turns:turns};
  }},
  A06: {kind:'self_buff',target:'自身',tgt:'self',apply(text) {
    const [value,turns]=rx(text,/^STR\+(\d+)%（(\d+)対象行動）$/);
    return {buff:{str:value/100},turns};
  }},
  A07: {kind:'attack',target:'敵単体',attribute:'武器50%＋固定打撃50%',apply(text) {
    const [value]=rx(text,/^DEF貫通(\d+)%$/);
    return {element:'blunt',defign:value/100};
  }},
  A08: {kind:'attack',target:'敵単体',apply(text) {
    const [value,turns]=rx(text,/^自身DEF\+(\d+)%（(\d+)対象行動）$/);
    return {rules:{attack_self_buff:{values:{def:value/100},turns}}};
  }},
  P01: {kind:'passive',apply(text) {
    const [rate]=rx(text,/^武器技MP-(\d+(?:\.\d+)?)%$/);
    return {rules:{mp_save:[{tag:'weapon',rate:rate/100}]}};
  }},
  P02: {kind:'passive',apply(text) {
    const [value]=rx(text,/^STR・最大HP各\+(\d+)%$/);
    return {mod:{str:value/100,hp:value/100}};
  }},
  P03: {kind:'passive',trigger:'DEF低下中の敵',apply:condition('target_def_down')},
  P04: {kind:'passive',trigger:'防御強化中の敵',apply:condition('target_def_buff')},
  P05: {kind:'passive',equipment:'剣',apply:condition('weapon_type',{weapons:['sword']})},
  P06: {kind:'passive',trigger:'通常攻撃命中',apply(text) {
    const [rate,turns]=rx(text,/^通常攻撃で出血（基礎付与率(\d+)%）（(\d+)対象行動）$/);
    assert(rate>0&&rate<=60&&turns===3);
    return {rules:{selected_normal_bleed:{rate:rate/100,turns}}};
  }},
  P07: {kind:'passive',apply(text) {
    const [value]=rx(text,/^斬撃属性部分\+(\d+)%$/);
    return {rules:{condition_damage:[{elements:['slash'],rate:value/100}]}};
  }},
  P08: {kind:'passive',apply(text) {
    const [value]=rx(text,/^通常攻撃ダメージ\+(\d+)%$/);
    return {rules:{selected_normal_damage:value/100}};
  }},
  U01: {kind:'attack',target:'敵全体',tgt:'all',apply(text) {
    const [m,value,turns,rate]=rx(text,/^W×(\d+(?:\.\d+)?)、武器属性。DEF(\d+)%低下・(\d+)行動・基礎(\d+)%$/);
    return {m,rules:{attack_after:{debuff:{def:value/100},rate:rate/100,turns}}};
  }},
};
export const warriorId = suffix => 'stage7_lab_warrior_'+suffix;
export const WAR_SKILLS = Object.keys(contracts);
export function createWarriorLab(base, game, {master, verification=false,run=null}={}) {
  const session = createWaterAttackLab(base,game,{master,verification,run});
  if (session.generation !== STAGE7_GENERATION) return session;
  assert.equal(master?.publicEnabled,false);
  for(const [suffix,c] of Object.entries(contracts)){
    const designId='V2-warrior-'+suffix,id=warriorId(suffix);
    const row=master.skills.find(x=>x.designId===designId);
    const {effectCandidate:e, ap, levels, baseMp, capacity}=row;
    assert.equal(row.jobId,'warrior');assert.deepEqual(ap.prerequisites,[]);
    const isFinal=suffix.startsWith('U'), passive=c.kind==='passive', attack=c.kind==='attack';
    assert.equal(row.kind,isFinal?'ultimate':passive?'passive':'active');
    assert.equal(row.levelMax,isFinal?1:5);assert.equal(levels.length,row.levelMax);
    if(isFinal){assert.equal(e.ex,100);assert.equal(e.v2ReferenceOnly.attribute,'武器100%');}
    else{
      assert.equal(e.equipment,c.equipment??(attack?'対応武器（種別の確定は要照合）':'なし（個別条件は要照合）'));
      assert.equal(e.trigger,c.trigger??'なし（有効な対象が必要）');
      assert.equal(e.tradeoff,'なし（MP/EX別欄）');
      if(attack)assert.equal(e.attribute,c.attribute??'武器100%');
    }
    if(c.target)assert.equal(e.target,c.target);
    const ranks=levels.map((l,i)=>{
      assert(l.level===i+1&&Number.isSafeInteger(l.ap)&&l.ap>0);
      if(attack&&!isFinal)assert(Number.isFinite(l.multiplier)&&l.multiplier>0);
      return {ap:l.ap,effect:{...(attack&&!isFinal?{m:l.multiplier}:{}),...c.apply(l.effectText)}};
    });
    assert.equal(ranks[0].ap,ap.learn);
    assert(!session.data.skills.has(id));
    // The authored weapon list is pending. Retain the mapped current skill’s
    // existing weapon categories as the isolated test baseline, not a decision.
    const legacy=session.data.skills.get(row.legacyEvidence.runtimeId);
    const weapons=attack?[...legacy.effect.weapons]:[];
    session.data.skills.set(id,{id,job:'warrior',name:row.name,kind:c.kind,isFinal,path:'lab',
      stage:Number(suffix.slice(1)),cost:capacity??0,apToLearn:ap.learn,mp:baseMp??0,
      effect:{master:true,retuned:true,prerequisites:[],weapons,
        tags:[isFinal?'ultimate':passive?'passive':'active',...(attack?['weapon']:[])],
        ...(attack?{base:'weapon'}:{}),...(c.tgt?{tgt:c.tgt}:{}),
        ...(c.limit?{target_limit:c.limit}:{}),...ranks[0].effect,levels:ranks.slice(1)}});
    // Replace only the candidate coverage/gate row; saved skill and skill data remain.
    for(const [key, item] of session.skills)if(item.designId===designId)session.skills.delete(key);
    session.skills.set(id,{id,designId,supportedMax:row.levelMax,proposedMax:row.levelMax,
      ultimateEligible:ap.countsForUltimate});
    session.unresolved=session.unresolved.filter(x=>x.designId!==designId);
  }
  return session;
}
export function resolveWarriorLab(session,battle,action,question,correct){
  if(action.type==='skill'&&action.skillId===warriorId('A02')){
    const targets=action.targets??[action.target];
    assert(Array.isArray(targets)&&targets.length>=1&&targets.length<=4&&
      new Set(targets).size===targets.length&&targets.every(t=>Number.isInteger(t)&&
        battle.enemies[t]?.hp>0&&!battle.enemies[t]?.statuses?.petrify),
    'Choose between one and four distinct living enemies');
    action={...action,targets,target:targets[0]};
  }
  if(action.type==='skill'&&action.skillId===warriorId('U01')){
    // The all-enemy attack must not accept a client-provided subset.
    const {targets,...canonical}=action;action=canonical;
  }
  return resolveWaterAttackLab(session,battle,action,question,correct);
}

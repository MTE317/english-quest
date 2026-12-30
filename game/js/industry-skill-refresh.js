import { machine as machineBase } from './job-effect-values.js';
import { playerReactions } from './player-reaction-rules.js';
// Gen 13 owns these optional payloads; none are in released catalogs.
export const industryRule=skill=>skill?.effect?.rules?.industry;
const valid=unit=>Boolean(unit?.hp>0&&unit?.remaining>0);
export const industryMachine=ally=>valid(ally?.machine)&&ally.machine.industry?ally.machine:null;
export const repairable=ally=>['machine','companion','puppet'].filter(k=>valid(ally?.[k]))
  .map(k=>ally[k]).find(unit=>unit.hp<unit.maxHp);
export const industryGuardActive=b=>b.industryGuardRound===b.round
  || b.allies.some(a=>industryMachine(a)?.guard?.remaining>0);
export const industryPrice=(machine,spec,reduction)=>Math.ceil(machine.maxHp*spec.cost*Math.max(0,1-reduction));
export function industryBlock(b,actor,skill,reduction=0){
  const r=industryRule(skill);if(!r)return '';
  const machine=industryMachine(b.allies[actor]);
  if(r.needsMachine&&!machine)return '機械がいない';
  if(r.cost&&machine.hp<=industryPrice(machine,r,reduction))return '機械の耐久が足りない';
  return '';
}
export function industryTargetBlock(game,b,actor,skill,action,analyzed){
  const r=industryRule(skill);if(!r)return '';
  const e=b.enemies[action.target], replacement=skill.effect.rules.choose_element;
  if(r.noBoss&&e?.boss)return 'ボスには石化が効かない';
  if(r.requiresAnalysis&&!analyzed(e))return '鑑定済みの敵を選んでください';
  if(r.repair&&(!game.party[action.target]?.hp||!repairable(b.allies[action.target])))return '耐久が減った随伴物を選んでください';
  if(replacement&&!replacement.includes(action.element))return '属性を選んでください';
  if(r.mode&&!['attack','durability'].includes(action.element))return '攻撃か耐久を選んでください';
  return '';
}
export function transformIndustry(a,skill,action={}){
  const r=industryRule(skill);
  if(!skill||skill.kind!=='attack')return skill;
  let els=r?.dynamic?[action.element]:(r?.elements??(skill.effect.element?[skill.effect.element]:skill.elements??[]));
  if(els.some(e=>typeof e!=='string'))return skill;
  const replacing=!skill.isFinal&&skill.effect.base==='mag'&&els.length>1&&a.industryReplace;
  if(replacing&&!els.includes(replacing))els=[replacing,...els.slice(1)];
  if(!r&&!replacing)return skill;
  return {...skill,elements:els,effect:{...skill.effect,element:els.length===1?els[0]:undefined,rules:{...skill.effect.rules,
    ...(skill.effect.base==='mag'&&!skill.effect.rules?.attack_reference?{attack_reference:{weights:{mag:1},equipment:['spell',1]}}:{}),
    industry:{...r,formula:true,elements:els}}}};
}
export function industryDamage(b,actor,skill,els,read,analyzed){
  const a=b.allies[actor],r=industryRule(skill),machine=industryMachine(a);
  const magic=skill?.kind==='attack'&&skill.effect?.base==='mag';
  const compound=magic&&r?.elements?.length>1&&els.length>1;
  const own=Boolean(a.advancedAction?.skillId===skill?.id&&a.currentActionClock===b.actionClock);
  const prepared=own&&!skill?.isFinal&&magic&&a.industryPrep?.clock!==b.actionClock?a.industryPrep?.m:0;
  let bonus=compound?read('industry_compound'):0;
  if(prepared)bonus+=read('industry_prepared_damage');
  if(analyzed)bonus+=read('industry_knowledge');
  if(r?.needsMachine&&machine)bonus+=(machine.mode==='attack'?machine.modeBonus:0)+(machine.overdrive?.rate??0);
  return {m:prepared&&compound?prepared:1,bonus,accuracy:magic?read('industry_magic_accuracy'):0};
}
export function industryPart(b,actor,enemyIndex,skill,element,weak,known,read){
  if(!weak)return 0;
  const a=b.allies[actor];
  return (known?read('industry_known_weak'):0)+(skill?.effect?.tags?.includes('machine')?read('industry_machine_weak'):0)
    +Object.values(a.masterEffects??{}).reduce((sum,e)=>sum+(e.industryWeak??0),0);
}
export function industryPartyDamage(b,actor,target){
  return Object.values(b.allies[actor].masterEffects??{}).reduce((sum,e)=>sum+
    (e.industrySpecies?.targets.includes(target)?e.industrySpecies.rate:0),0);
}
export function industryPartyAccuracy(b,actor,target){
  return Object.values(b.allies[actor].masterEffects??{}).reduce((sum,e)=>sum+
    (e.industryAccuracy?.targets.includes(target)?e.industryAccuracy.rate:0),0);
}
export function resolveIndustrySupport(b,actor,skill,target,action,cm,ctx){
  const r=industryRule(skill);if(!r)return;
  const a=b.allies[actor], machine=industryMachine(a);
  if(r.prepare)a.industryPrep={m:1+(r.prepare-1)*cm,clock:b.actionClock};
  if(r.replace){a.industryReplace=action.element;a.industryReplaceClock=b.actionClock;}
  if(r.scan)for(const index of r.scanAll?ctx.enemies():[target])ctx.scan(index,r.scan);
  const bonus=1+ctx.read('industry_analysis_support')+(ctx.enemies().some(i=>ctx.analyzed(i))?ctx.read('industry_knowledge'):0);
  if(r.shield)ctx.shield(target,r.shield*bonus*cm,action.element,r.turns);
  if(r.erosion&&skill.kind!=='attack')ctx.erode(target,action.element,r.erosion*cm,r.rate*cm,r.turns);
  if(r.partyWeak||r.partySpecies||r.partyAccuracy){
    const targets=r.scanAll||r.partyAccuracy?ctx.enemies().filter(i=>ctx.analyzed(i)):[target];
    if(r.partyAccuracy&&action.variant==='share'&&!targets.includes(action.share))targets.push(action.share);
    for(const t of ctx.allies())ctx.grant(t,{
      ...(r.partyWeak?{industryWeak:r.partyWeak*cm*bonus}:{}),
      ...(r.partySpecies?{industrySpecies:{targets,rate:r.partySpecies*cm*bonus}}:{}),
      ...(r.partyAccuracy?{industryAccuracy:{targets,rate:r.partyAccuracy*cm*bonus}}:{}),
      remaining:r.turns,
    });
  }
  if(r.deploy){
    const base=Math.max(1,Math.floor(ctx.maxHp()*machineBase.hp));
    a.machine={industry:true,hp:base,maxHp:base,base,remaining:r.turns,mode:'attack',modeBonus:0,grantedClock:b.actionClock};
    if(r.overload)a.machine.overdrive={rate:r.overload*cm,remaining:r.turns,grantedClock:b.actionClock};
  }
  if(r.guard&&machine)machine.guard={target,remaining:r.turns,turns:r.turns,placedClock:b.actionClock};
  if(r.mode&&machine){
    machine.mode=action.element;
    machine.modeBonus=r.mode*cm;
    machine.maxHp=action.element==='durability'?Math.round(machine.base*(1+machine.modeBonus)):machine.base;
    machine.hp=Math.min(machine.hp,machine.maxHp);
    machine.modeUntil={remaining:r.turns,clock:b.actionClock};
  }
  if(r.repair) {
    const owner=b.allies[target];
    const unit=action.device&&['machine','puppet','companion'].includes(action.device)?owner[action.device]:repairable(owner);
    if(!valid(unit))return;
    if(unit)unit.hp=Math.min(unit.maxHp,unit.hp+Math.floor(ctx.repair(r.repair*cm)*(1+ctx.read('industry_repair_bonus'))));
  }
  if(r.cost&&machine){
    machine.hp-=industryPrice(machine,r,ctx.read('industry_machine_cost'));
    machine.overdrive={rate:r.overload*cm,remaining:r.turns,grantedClock:b.actionClock};
  }
  if(r.consume)delete a.machine;
}
export function finishIndustryOpportunity(b,actor){
  const a=b.allies[actor], machine=industryMachine(a);
  if(a.industryPrep&&a.industryPrep.clock!==b.actionClock)delete a.industryPrep;
  if(a.industryReplace&&a.industryReplaceClock!==b.actionClock){delete a.industryReplace;delete a.industryReplaceClock;}
  if(machine?.modeUntil&&machine.modeUntil.clock!==b.actionClock&&--machine.modeUntil.remaining<=0){
    machine.mode='attack';machine.modeBonus=0;machine.maxHp=machine.base;
    machine.hp=Math.min(machine.hp,machine.maxHp);delete machine.modeUntil;
  }
  if(!playerReactions(b)&&machine?.guard?.turns&&machine.guard.placedClock!==b.actionClock&&--machine.guard.turns<=0)delete machine.guard;
}
export function industryAffinity(enemy,element,raw){
 if(!enemy?.industryResists)return raw;
 const max=Math.max(0,...Object.values(enemy.industryResists).filter(e=>e.element===element).map(e=>e.rate));
 return raw>0?Math.min(2,raw+max):0;
}
export function finishIndustryEnemy(enemy){
 for(const [k,r] of Object.entries(enemy.industryResists??{}))if(!Number.isInteger(r.roundThrough)&&--r.remaining<=0)delete enemy.industryResists[k];
}

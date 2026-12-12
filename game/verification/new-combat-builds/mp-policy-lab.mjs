// Opt-in verification only. No engine imports this module.
import assert from 'node:assert/strict';
import { affixSum,gearDef } from '../../js/character.js';
import { affixBattleV2,cappedEquipmentRate } from '../../js/affix-combat-v2.js';
import { memberMods } from '../../js/growth.js';
import { masterTags,passiveRules } from '../../js/job-combat.js';
import { actionOptions } from '../../js/battle.js';
import { resolveCappedMagicTrial } from './magic-surcharge-lab.mjs';

const finiteRate = n => Number.isFinite(n) && n >= 0;
const integerMp = n => Number.isSafeInteger(n) && n >= 0;
export function classifyMagicBudget(data,game,battle,actor,command,{cap=.4,review=null}={}){
  assert(finiteRate(cap),'expected a non-negative candidate rate');
  const member=game.party[actor];
  const s=actionOptions(data,game,battle,actor).skills.find(row=>row.skill.id===command.skillId)?.skill;
  if(command.type!=='skill'||!s||s.isFinal||s.kind!=='attack'||s.effect.base!=='mag'
      ||masterTags(s).some(t=>['reaction','trap'].includes(t))
      ||s.effect.rules?.proxy_attack||s.effect.rules?.nature_beast||s.effect.jump_landing)
    return {status:'excluded',reason:'not a directly selected MAG attack skill'};
  if(!affixBattleV2(data,battle))
    return {status:'unresolved',reason:'the live MAGIC_DMG direct-affix path is not active in this battle'};
  // Freeze the known terms. Conditional sources must not disappear just
  // because the review for a simple fixture says "none".
  const ally=battle.allies[actor];
  const unresolved=Boolean(memberMods(data,member).magic_damage
    ||battle.field||ally.currentBoost
    ||Object.values(ally.masterEffects??{}).some(x=>x.magicDamage||x.conditionalMagic)
    ||passiveRules(data,member).some(x=>x.matching_field_magic||x.hex_status_magic||x.witch_element_magic||x.condition_damage));
  if(unresolved)return {status:'unresolved',reason:'magic-specific passive or battle state is outside the audited subset'};
  const sources=[];
  for(const [slot,gear] of Object.entries(member.equip??{})){
    if(!gear)continue;
    const rate=affixSum({...member,equip:{[slot]:gear}},'MAGIC_DMG',data,{includeFixed:false})/100;
    if(rate) sources.push({kind:'equipment',id:gear.uid??slot,slot,name:gearDef(data,gear).name,rate});
  }
  const equipment=cappedEquipmentRate(data,member,'MAGIC_DMG');
  // No implicit assumption that unmapped/conditional sources are zero.
  if(!review||review.skillId!==s.id||review.target!==command.target||review.otherMagicSpecific!=='none')
    return {status:'unresolved',reason:'magic-specific conditions require an explicit per-skill/target fixture review',equipment,sources};
  return {status:'fixture-classified',cap,used:equipment,equipment,sources,
    excluded:['generic attack','elemental','status/type','healing','unclassified sources']};
}

export function resolveClassifiedSurcharge(data,game,battle,command,opts={}){
  const info=classifyMagicBudget(data,game,battle,battle.turn?.i,command,opts);
  if(info.status!=='fixture-classified')return {classification:info,executed:false};
  return {classification:info,executed:true,...resolveCappedMagicTrial(data,game,battle,command,{
    cap:info.cap,used:info.used,correct:opts.correct??true,pickedBoost:opts.pickedBoost??true})};
}

// A pure ledger: the caller supplies non-negative, post-cost room/available
// values, one event ID per resolution. No undo, saves, or hidden MP mutation.
export function expeditionMpLedger(maxima,{ratio=.5}={}){
  assert(Array.isArray(maxima)&&maxima.length&&maxima.every(integerMp));
  assert(finiteRate(ratio)&&ratio<=1);
  const initial=Math.floor(maxima.reduce((a,b)=>a+b,0)*ratio);
  assert(integerMp(initial),'unsafe budget total');
  const events=new Set();let available=initial;
  return {
    get initial(){return initial;},
    get remaining(){return available;},
    apply({eventId,kind,request,room,donorMp=0}){
      assert(typeof eventId==='string'&&eventId&&!events.has(eventId),'duplicate or missing MP event');
      assert(['generation','transfer','normal-exempt'].includes(kind),'unknown MP origin');
      assert([request,room,donorMp].every(integerMp),'invalid MP delta');
      const delivered=Math.min(request,room,kind==='generation'?available:kind==='transfer'?donorMp:Infinity);
      const debit=kind==='transfer'?delivered:0;
      const charged=kind==='generation'?delivered:0;
      events.add(eventId);available-=charged;
      return {delivered,debit,charged,remaining:available};
    }
  };
}

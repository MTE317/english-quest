// Offline action adapter, not imported by the game. The rate already used in
// the magic group is injected by the test. The full classifier is NOT here.
import assert from 'node:assert/strict';
import { actionOptions, resolvePending, setPending } from '../../js/battle.js';
import { passiveRules } from '../../js/job-combat.js';

const id='black_mage_P01';

export function planMagicSurcharge(boost,{cap,used}){
  assert(Number.isFinite(cap)&&cap>=0&&Number.isFinite(used)&&used>=0,
    'explicit magic-group budget required (non-negative rates)');
  if(!boost)return {enabled:false,bonus:0,extraMp:0};
  const bonus=Math.min(boost.damage,Math.max(0,cap-used));
  return bonus>1e-10?{enabled:true,bonus,extraMp:boost.mp}:{enabled:false,bonus:0,extraMp:0};
}

function offer(data,game,battle,actor,command,budget){
  const entry=actionOptions(data,game,battle,actor).skills.find(x=>x.skill.id===command.skillId);
  assert(entry&&entry.reason==='',entry?.reason??'not an equipped active skill');
  const source=passiveRules(data,game.party[actor]).find(r=>r.mp_boost);
  assert(!source||source.skill.id===id,'this lab only handles the current Magic Focus source');
  const boost=entry.boost&&source?.mp_boost;
  return planMagicSurcharge(boost,budget);
}

export function resolveCappedMagicTrial(data,game,battle,command,{cap,used,correct=true,pickedBoost=true}){
  assert(command.type==='skill'&&battle.turn?.side==='ally'&&!battle.pending&&!battle.result);
  const actor=battle.turn.i, use=offer(data,game,battle,actor,command,{cap,used});
  let view=data;
  if(pickedBoost&&use.enabled){
    const original=data.skills.get(id);
    const rules=original.effect.rules;
    view={...data,skills:new Map(data.skills)};
    view.skills.set(id,{...original,effect:{...original.effect,rules:{...rules,
      mp_boost:{...rules.mp_boost,damage:use.bonus}}}});
  }
  setPending(battle,{...command,boost:pickedBoost&&use.enabled},{wordId:'magic-surcharge-lab'});
  const result=resolvePending(view,game,battle,correct);
  return {use,result};
}

import { starChart, companionHp } from './job-effect-values.js';
import {createBattleMpBudget,bindBattleMpBudget,deliverBattleMp,generationBudgetBlock} from './battle-mp-budget.js';
import {maxHp,maxMp} from './character.js?v=enemy-redesign-runtime-3';
import {grantMasterEffect,passiveRules,ruleNumber} from './job-combat.js?v=enemy-redesign-runtime-3';
import {usesSkillRefresh,skillRefreshVersion} from './skill-refresh.js';

export const horizonRule=s=>s?.effect?.rules?.horizon;
const alive=(game,b,t)=>game.party[t]?.hp>0&&!b.allies[t]?.statuses?.petrify;
const enemy=(b,t)=>b.enemies[t]?.hp>0&&!b.enemies[t]?.statuses?.petrify;
const friends=(game,b)=>game.party.flatMap((_,i)=>alive(game,b,i)?[i]:[]);
const foes=b=>b.enemies.flatMap((_,i)=>enemy(b,i)?[i]:[]);
const supportType=row=>row.type==='heal'||row.type==='shield';
const singleType=row=>row.type==='attack'||supportType(row);
const own=(b,i)=>(b.horizonForecasts??[]).filter(f=>f.actor===i);

export function horizonAllowance(data,game) {
  if(!usesSkillRefresh(data,game)||skillRefreshVersion(game)<11)return undefined;
  // Midpoint from the #509 test range, not a live balance decision.
  return createBattleMpBudget(Math.floor(game.party.reduce((total,m)=>total+maxMp(data,m),0)*.5));
}
const book=b=>{
  if(!b.horizonMpBudget)return null;
  // A serialized ledger is rebound to a short-lived carrier. No generic
  // generation path silently changes and JSON reload does not grant a new pool.
  const carrier={};bindBattleMpBudget(carrier,b.horizonMpBudget);return carrier;
};
const spirit=b=>b.companion?.hp>0&&b.companion.remaining>0;
const petKeys=['companion','puppet','machine'];
const petTargets=(game,b)=>friends(game,b).flatMap(i=>petKeys.filter(key=>b.allies[i][key]?.hp>0&&b.allies[i][key].hp<b.allies[i][key].maxHp)
  .map(key=>({target:i,key,label:`${game.party[i].name}の${key==='companion'?'相棒':key==='puppet'?'人形':'装置'}`})));

export function horizonChoices(game,b,actor,skill){
  const r=horizonRule(skill);
  if(r?.petHeal)return petTargets(game,b).map((row,index)=>({index,label:row.label}));
  if(!r?.accelerate&&!r?.redirect)return [];
  return own(b,actor).flatMap((row,index)=>{
    if(r.redirect&&!singleType(row))return [];
    const targets=supportType(row)?friends(game,b):foes(b);
    const targetReasons=Object.fromEntries(targets.map(t=>[t,t===row.target?'現在の予兆と別の対象を選んでください':
      supportType(row)&&own(b,actor).some(f=>f!==row&&f.id===row.id&&f.target===t)?'同じ予兆が予約済み':'']));
    if(r.redirect&&!targets.some(t=>!targetReasons[t]))return [];
    if(r.accelerate&&singleType(row)&&!targets.includes(row.target))return [];
    return [{index,label:row.name,...(r.redirect&&{targetReasons})}];
  });
}
export function horizonTarget(game,b,actor,skill,action={}){
  const r=horizonRule(skill);if(!r)return null;
  if(r.accelerate||r.petHeal)return 'self';
  if(r.redirect){const row=own(b,actor)[action.resourceIndex??0];return row&&supportType(row)?'ally':'enemy';}
  return r.target;
}
function mpTargets(data,game,b,i,r){
  return (r.target==='allies'?friends(game,b):friends(game,b).filter(t=>r.mp!=='transfer'||t!==i))
    .filter(t=>game.party[t].mp<maxMp(data,game.party[t]));
}
export function horizonBlock(data,game,b,i,skill){
  const r=horizonRule(skill);if(!r)return '';
  if((r.accelerate||r.redirect||r.petHeal)&&!horizonChoices(game,b,i,skill).length)return '使える予約・随伴物がない';
  if(r.petGuard&&!spirit(b.allies[i]))return '相棒が必要';
  if(r.forecast){
    const rows=own(b,i).filter(x=>x.id===skill.id);
    if(supportType({type:r.forecast})){
      if(friends(game,b).every(t=>rows.some(row=>row.target===t)))return '対象はすでに予約済み';
    }else if(rows.length)return '同じ技能が予約済み';
  }
  if(r.mp==='generate'){
    if(!b.horizonMpBudget)return '遠征のMP生成枠がない';
    if(b.horizonMpBudget.closed)return '遠征中のMP生成枠を使い切った';
    const reason=generationBudgetBlock(book(b));if(reason)return reason;
  }
  if((r.mp==='generate'||r.mp==='transfer')&&!mpTargets(data,game,b,i,r).length)return '補給できる味方がいない';
  return '';
}
export function horizonTargetBlock(data,game,b,i,skill,action,fee=0){
  const r=horizonRule(skill);if(!r)return '';
  const t=action.target, kind=horizonTarget(game,b,i,skill,action);
  if(kind==='ally'&&!alive(game,b,t)||kind==='enemy'&&!enemy(b,t))return '行動可能な対象を選んでください';
  if(r.redirect||r.accelerate||r.petHeal){
    const choice=horizonChoices(game,b,i,skill).find(x=>x.index===(action.resourceIndex??0));
    if(!choice)return '予約・随伴物を選んでください';
    if(choice.targetReasons?.[t])return choice.targetReasons[t];
  }
  if(r.forecast&&kind==='ally'&&own(b,i).some(row=>row.id===skill.id&&row.target===t))return '同じ予兆が予約済み';
  if((r.mp==='generate'||r.mp==='transfer')&&kind==='ally'&&!mpTargets(data,game,b,i,r).includes(t))return '補給できる味方を選んでください';
  if(r.mp==='transfer'&&game.party[i].mp<=fee)return '譲渡するMPが足りない';
  return '';
}
function resolve(data,game,b,row,ctx){
  if(!alive(game,b,row.actor))return;
  const targets=row.type==='attack_all'?foes(b):row.type==='heal_all'?friends(game,b):[row.target];
  for(const t of targets){
    if((row.type==='attack'||row.type==='attack_all')&&enemy(b,t))ctx.attack(row,t);
    if((row.type==='heal'||row.type==='heal_all')&&alive(game,b,t))ctx.heal(row,t);
    if(row.type==='shield'&&alive(game,b,t))ctx.shield(row,t);
  }
}
function release(data,game,b,predicate,ctx){
  const selected=(b.horizonForecasts??[]).filter(predicate);
  if(!selected.length)return;
  for(const row of selected){
    const other=row.alternative,member=game.party[row.target];
    if(!other||!member||own(b,row.actor).some(x=>x.type===other.type))continue;
    const ratio=member.hp/maxHp(data,member);
    if(other.type==='heal'?ratio<=.5:ratio>=.9)Object.assign(row,other);
  }
  b.horizonForecasts=b.horizonForecasts.filter(row=>!selected.includes(row));
  for(const row of selected)resolve(data,game,b,row,ctx);
}
export function horizonAtRound(data,game,b,ctx){
  release(data,game,b,row=>row.when==='round'&&row.due<=b.round,ctx);
}
export function horizonAtAlly(data,game,b,actor,ctx){
  if(!alive(game,b,actor))return;
  release(data,game,b,row=>row.when==='ally'&&row.target===actor&&row.due<=b.round,ctx);
}
export function horizonThrift(data,member){return passiveRules(data,member).find(p=>p.horizon_thrift)?.horizon_thrift??null;}
export function horizonPartyMpSave(data,game,b){
  if(!b.horizonMpBudget)return;
  b.horizonPartyMpSave=Math.max(0,...friends(game,b).map(i=>ruleNumber(data,game.party[i],'horizon_party_mp_save')));
}
export function horizonMpSave(data,member,skill,b,i){
  if(skill.isFinal||!(skill.mp>0)||skillRefreshVersion(member)<11)return 0;
  return (b?.horizonPartyMpSave??0)+(i!=null?b?.allies[i]?.horizonTicket?.rate??0:0)
    +(member.mp<=maxMp(data,member)*.3?ruleNumber(data,member,'horizon_low_mp_save'):0)
    +(horizonThrift(data,member)?.rate??0);
}
export function horizonOpportunityDone(b,actor){
  const a=b.allies[actor];
  if(a.horizonGuide&&a.horizonGuide.clock!==b.actionClock)delete a.horizonGuide;
}
export function horizonAttackBonus(data,game,b,i,target,skill,base){
  const m=game.party[i],a=b.allies[i],e=b.enemies[target],r=skill?.effect?.rules;
  const direct=!r?.horizon_release&&!skill?.effect?.tags?.some(tag=>['reaction','trap','followup'].includes(tag));
  return (r?.horizon_pet_strike?ruleNumber(data,m,'horizon_pet_damage'):0)
    +(direct&&a.horizonGuide?.clock!==b.actionClock?(a.horizonGuide?.rate??0):0)
    +(e?.redesignCharge?ruleNumber(data,m,'horizon_telegraphed_damage'):0)
    +(direct&&base==='weapon'&&(a.advancedAction?.horizonMultiTargets??0)>1?ruleNumber(data,m,'horizon_multi_damage'):0);
}
export function runHorizon(data,game,b,i,skill,target,cm,action,ctx){
  const r=horizonRule(skill),member=game.party[i],a=b.allies[i], clock=b.actionClock;
  if(!r)return false;
  if(r.forecast||r.starUltimate){
    b.horizonForecasts??=[];
    const queue=(type,m,{when,at=target,due=b.round+1,turns=3}={})=>{
      const bonus=ruleNumber(data,member,type.startsWith('attack')?'horizon_forecast_attack':'horizon_forecast_support');
      const power=m*(1+bonus);
      let alternative;
      if(action.variant==='switch'&&['heal','shield'].includes(type)){
        const other=ctx.forecastSkill(i,type==='heal'?'V2-astrologer-A02':'V2-astrologer-A04',skill.id);
        const rule=horizonRule(other),value=rule.m*(1+bonus);
        alternative={type:rule.forecast,id:other.id,name:other.name,power:value,turns:rule.turns??3,
          snapshot:ctx.snapshot(i,other,rule.forecast,value,cm)};
      }
      b.horizonForecasts.push({actor:i,id:skill.id,name:skill.name,type,target:at,when,due,turns,power,cm,alternative,
        snapshot:ctx.snapshot(i,skill,type,power,cm)});
    };
    if(r.starUltimate){
      // One queued copy per ordinary effect type. Other reservations survive.
      const types=new Set();
      release(data,game,b,row=>{
        if(row.actor!==i||types.has(row.type)||row.id===skill.id)return false;
        types.add(row.type);return true;
      },ctx);
      queue('attack_all',starChart.attack,{when:'ally',at:i});
      queue('heal_all',starChart.heal,{when:'ally',at:i});
    }else{
      const support=supportType({type:r.forecast});
      queue(r.forecast,r.m,{when:support?'ally':'round',due:support?b.round:b.round+1,turns:r.turns});
    }
  }
  if(r.accelerate||r.redirect){
    const row=own(b,i)[action.resourceIndex??0];
    if(r.accelerate)release(data,game,b,x=>x===row,ctx);else row.target=target;
  }
  if(r.guide)b.allies[target].horizonGuide={rate:r.guide*cm,clock};
  if(r.pet){
    const hp=Math.max(1,Math.floor(maxHp(data,member)*companionHp*(1+ruleNumber(data,member,'horizon_pet_hp'))*cm));
    a.companion={hp,maxHp:hp,remaining:3,grantedClock:clock,guard:null,horizon:true};
  }
  if(r.petGuard)a.companion.guard={target,remaining:3,placedClock:clock,relay:action.variant==='relay'};
  if(r.petHeal){
    const {target:t,key}=petTargets(game,b)[action.resourceIndex??0];
    const unit=b.allies[t][key];
    unit.hp=Math.min(unit.maxHp,unit.hp+ctx.recovery(i,skill,r.petHeal,cm));
  }
  if(r.mp==='discount'||r.mp==='ticket')for(const t of r.target==='allies'?friends(game,b):[target]){
    if(r.mp==='discount')grantMasterEffect(b,t,skill.id,{skillId:skill.id,source:i,remaining:r.turns,mpSave:[{tag:'active',rate:r.rate*cm}]});
    else if(!b.allies[t].horizonTicket||b.allies[t].horizonTicket.rate<=r.rate*cm)b.allies[t].horizonTicket={rate:r.rate*cm};
  }
  if(r.mp==='generate'||r.mp==='transfer'){
    const carrier=r.mp==='generate'?book(b):null;
    const boost=ruleNumber(data,member,'horizon_supply_boost');
    for(const t of r.target==='allies'?friends(game,b):[target]){
      const recipient=game.party[t],maximum=maxMp(data,recipient);
      const request=Math.floor(maximum*r.rate*(1+boost)*cm);
      const actual=deliverBattleMp(carrier??b,{kind:r.mp==='generate'?'generation':'transfer',recipient,maximum,request,
        ...(r.mp==='transfer'&&{donor:member})});
      if(actual>0)ctx.log(`${recipient.name}のMPが${actual}回復`);
    }
  }
  return true;
}

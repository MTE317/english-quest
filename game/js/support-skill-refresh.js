import { danceFinish } from './job-effect-values.js';
import { playerSupport } from './player-support-rules.js?v=player-support-1';
import { playerReactions } from './player-reaction-rules.js';
import { supportCureIds } from './skill-cure-targets.js';
import { activeField, grantMasterEffect, passiveRules } from './job-combat.js?v=enemy-redesign-runtime-3-skill-fixed-1';

export const supportRule=skill=>skill?.effect?.rules?.support_refresh;
const passives=(data,m)=>m.skillRefreshVersion>=4?passiveRules(data,m).filter(p=>p.support_refresh):[];
const total=(data,m,key)=>passives(data,m).reduce((sum,p)=>sum+(p.support_refresh[key]??0),0);
const statuses=data=>[...data.statusEffects.keys()].filter(id=>!['taunt','statdown'].includes(id));
const alive=(game,b,i)=>Boolean(game.party[i]?.hp>0&&!b.allies[i]?.statuses?.petrify);

export function supportEntry(data,game,b) {
  for(const [i,m] of game.party.entries())if(alive(game,b,i))for(const p of passives(data,m)){
    const r=p.support_refresh.entryRes;
    if(r)grantMasterEffect(b,i,p.skill.id,{source:i,skillId:p.skill.id,remaining:r.turns+total(data,m,'statusTurns'),
      statusResist:{statuses:statuses(data),rate:r.rate}});
  }
}
export function supportElementPart(data,game,b,actor,skill,el){
  const m=game.party[actor],field=activeField(game,b);
  return (field?.element===el?((field.partOnly?field.rate:0)+total(data,m,'fieldDamage')):0)
    +(skill?.kind==='attack'&&skill.effect.base==='mag'&&['wind','earth','water'].includes(el)?total(data,m,'terrainMagic'):0)
    +passives(data,m).reduce((n,{support_refresh:p})=>n+(p.elementDamage?.element===el?p.elementDamage.rate:0),0);
}
export const supportFieldResist=(game,b,el)=>activeField(game,b)?.element===el?b.field.allyResist??0:0;
export const supportElementAffinity=(enemy,el,value)=>value+(enemy.debuffs?.[`support:eres:${el}`]?.[0]??0);
export function supportMpRate(data,m,skill,b){
  if(skill.kind!=='attack'||skill.effect.base!=='mag')return 0;
  const element=supportRule(skill)?.releaseField?b?.field?.element:skill.effect.element;
  return element&&element!=='none'||skill.elements?.some(el=>el!=='none')||skill.effect.rules?.choose_element?.some(el=>el!=='none')
    ?total(data,m,'elementMp'):0;
}
function variation(data,game,b,actor,skill){
  const r=supportRule(skill),previous=b.allies[actor].supportLastDance;
  return (r?.dance||r?.danceFinish)&&previous&&previous!==skill.id?total(data,game.party[actor],'danceVariety'):0;
}
export function supportSkillPower(data,game,b,actor,skill,action){
  const r=supportRule(skill);
  if(!r)return skill;
  const field=activeField(game,b);
  const factor=1+variation(data,game,b,actor,skill)+(skill.kind==='heal'&&r.dance?total(data,game.party[actor],'dancePower'):0);
  return {...skill,...(r.releaseField&&field?{elements:[field.element]}:{}),effect:{...skill.effect,
    m:(skill.effect.m??1)*factor*(r.fieldMatchMultiplier&&field?.element===action.element?r.fieldMatchMultiplier:1),
    ...(r.releaseField&&field?{element:field.element}:{})}};
}
export function supportSkillDone(b,i,skill,voluntary,performed){
  const a=b.allies[i],r=supportRule(skill);
  if(voluntary&&performed&&r?.dance){a.supportLastDance=skill.id;a.supportDanceGroup=r.dance;}
  else{delete a.supportLastDance;delete a.supportDanceGroup;}
}
export const supportStatusRate=(data,m,id,rate)=>id==='charm'?Math.min(1,rate*(1+total(data,m,'charmRate'))):rate;

const matches=(r,p)=>r.scope==='magic'?p.magic:r.element===p.element;
export function absorbScopedShield(effect,source,damage){
  if(!effect.shieldScope)return damage;
  if(!source.parts)return source.direct&&matches(effect.shieldScope,source)?damage:0;
  return Math.min(damage,source.parts.reduce((n,p)=>n+(matches(effect.shieldScope,p)?p.damage:0),0));
}
export function spendShieldParts(effect,source,amount){
  for(const p of source.parts??[]){
    if(effect.shieldScope&&!matches(effect.shieldScope,p))continue;
    const cut=Math.min(p.damage,amount);p.damage-=cut;amount-=cut;if(!amount)break;
  }
}
export function supportTargetBlock(data,game,b,i,skill,target,{maxHp}){
  const r=supportRule(skill);
  if(!r||skill.effect.tgt!=='single'||['attack','debuff','status'].includes(skill.kind))return '';
  if(skill.kind==='revive')return game.party[target]&&game.party[target].hp<=0&&!b.allies[target]?.statuses?.petrify
    ?'':'戦闘不能の味方を選んでください';
  if(!alive(game,b,target))return '生存している味方を選んでください';
  const a=b.allies[target];
  if(r.cure&&!r.elementResist&&!supportCureIds(data,r.cure).some(id=>a.statuses[id]))return '治療できる状態異常がない';
  if(r.prevent&&Object.values(a.masterEffects??{}).some(e=>e.supportPrevention?.charges>0))return '状態異常予防が有効です';
  if(skill.kind==='heal'&&(game.party[target].hp>=maxHp(data,game.party[target])||
    Object.keys(a.statuses).some(id=>data.statusEffects.get(id)?.kind==='noheal')))return 'HPを回復できない';
  return '';
}
export function supportSkillBlock(data,game,b,i,skill,ctx){
  const r=supportRule(skill);
  if(!r)return '';
  if((r.fieldResist||r.releaseField)&&!activeField(game,b))return '属性の場がない';
  if(r.previousDance&&!b.allies[i].supportLastDance)return '直前に舞を使ってください';
  if(r.barrier&&!game.party.some((_,t)=>alive(game,b,t)&&ctx.shieldRoom(data,game,b,t,skill.id)>0))return '防護の空きがない';
  if(r.cure==='general'&&skill.effect.tgt==='all'&&!game.party.some((_,t)=>alive(game,b,t)&&supportCureIds(data,'general').some(id=>b.allies[t].statuses[id])))
    return '治療できる状態異常がない';
  if(!game.party.some((_,t)=>!supportTargetBlock(data,game,b,i,skill,t,ctx)))return '対象にできる味方がいない';
  return '';
}
export function supportPrevented(data,game,b,target,status,heal,log){
  const first=Object.entries(b.allies[target].masterEffects??{}).find(([,e])=>e.supportPrevention?.charges>0);
  if(!first)return false;
  const [key,e]=first, a=b.allies[e.source], m=game.party[e.source];
  if(--e.supportPrevention.charges<=0)delete b.allies[target].masterEffects[key];
  if(a&&m?.hp>0&&(playerReactions(b)||a.supportPreventionHealRound!==b.round)&&e.supportPrevention.heal>0){
    a.supportPreventionHealRound=b.round;heal(target,e.supportPrevention.heal);
  }
  log(`${game.party[target].name}は状態異常を防いだ`);return true;
}
export function applySupportSkill(data,game,b,i,skill,target,cm,action,ctx){
  const r=supportRule(skill);
  if(!r)return;
  const m=game.party[i],a=b.allies[i];
  const bonus=(1+variation(data,game,b,i,skill)+(r.dance||r.danceFinish?total(data,m,'dancePower'):0))*cm;
  const shrine=1+(r.shrineSupport||r.statusResist||r.prevent?total(data,m,'shrinePower'):0);
  if(r.field){
    const {element,rate,resist,turns}=r.field;
    b.field={element,rate:rate*cm,allyResist:resist*cm,partOnly:true,remaining:turns+total(data,m,'fieldTurns'),
      source:i,skillId:skill.id,grantedClock:b.actionClock};
  }
  if(r.releaseField)delete b.field;
  if(r.erosion){
    const e=b.enemies[target];
    if(ctx.roll(target,'statdown',r.chance*cm)){ctx.buff(e.debuffs??={},`support:eres:${action.element}`,r.erosion+(skill.effect.f2==='V2-elementalist-A10' && b.field?.element===action.element ? .05 : 0),r.turns);ctx.log(`${e.name}の属性耐性が下がった`);}
    else ctx.log(`${e.name}は属性耐性低下を防いだ`);
  }
  const ts=skill.effect.tgt==='all'?game.party.flatMap((m,t)=>m.hp>0&&(!b.allies[t].statuses.petrify||r.cure==='all')?[t]:[]):
    [skill.effect.tgt==='self'?i:target];
  for(const t of ts){
    if(r.cure){
      const before=Object.keys(b.allies[t].statuses).length;
      ctx.cure(t,supportCureIds(data,r.cure),r.count??Infinity,Math.min(1,cm*shrine));
      if(Object.keys(b.allies[t].statuses).length<before){
        const rate=total(data,m,'cureHeal');if(rate)ctx.rawHeal(t,ctx.maxHp(t)*rate*shrine);
      }
    }
    const effect={source:i,skillId:skill.id,remaining:r.turns??3},element=r.element??action.element,values={...r.values};
    if(r.danceFinish){
      const group=a.supportDanceGroup;
      if(group==='speed')values.spd=danceFinish.speed;else if(group==='guard')values.eva=danceFinish.guard;else values.str=danceFinish.strength;
    }
    if(r.elementResist)values[`eres:${element}`]=r.elementResist*shrine;
    if(r.fieldResist)values[`eres:${b.field.element}`]=r.fieldResist;
    if(Object.keys(values).length)effect.values=Object.fromEntries(Object.entries(values).map(([k,v])=>[k==='dmg'?'support_dmg':k,v*bonus]));
    if(r.statusResist){
      effect.statusResist={statuses:statuses(data),rate:r.statusResist*bonus*shrine};
      effect.remaining+=total(data,m,'statusTurns');
    }
    if(r.regen)effect.regen={trigger:'end',amount:ctx.healing(r.regen)*cm};
    if(r.nextDamage){effect.untilDirect=true;effect.nextDamage={direct:true,rate:r.nextDamage*bonus};}
    if(r.prevent&&ctx.chance(Math.min(1,cm*shrine)))effect.supportPrevention={charges:playerReactions(b)?.prevention_charges??1,heal:total(data,m,'preventHeal')};
    if(r.barrier){effect.shield=ctx.shield(t,r.barrier.m*cm);if(skill.effect.f2==='V2-shrine_maiden-A07')effect.f2Resist=.1;effect.shieldScope={scope:r.barrier.scope,element};effect.remaining=r.barrier.turns;}
    if(effect.values||effect.statusResist||effect.regen||effect.nextDamage||effect.supportPrevention||effect.shield>0){
      if(r.kagura)for(const [key,e] of Object.entries(b.allies[t].masterEffects))if(e.supportKagura)delete b.allies[t].masterEffects[key];
      // The ultimate's resistance lasts longer; its heals keep their original count.
      if(playerSupport(b)&&skill.id==='V2-shrine_maiden-U01'&&effect.statusResist&&effect.regen){
        grantMasterEffect(b,t,skill.id+':resist',{source:i,skillId:skill.id,remaining:effect.remaining,statusResist:effect.statusResist});
        delete effect.statusResist;
      }
      grantMasterEffect(b,t,skill.id,{...effect,...(r.kagura?{supportKagura:true}:{})});
    }
  }
}

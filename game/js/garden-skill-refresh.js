import { putMasterDebuff } from './player-support-rules.js?v=player-support-1';
// Plain serializable fields integrate with the shared action/round clocks.
export const gardenRule=skill=>skill?.effect?.rules?.garden;
export const gardenValue=(passives,key)=>passives.reduce((sum,p)=>sum+(p.garden_passive?.[key]??0),0);
export const gardenBeast=a=>Boolean(a?.masterEffects?.gardenBeast?.remaining>0);
export function gardenTargetKind(skill){
  return {enemy:'enemy',enemy_all:'enemies',four_enemies:'enemies',ally:'ally',party:'allies',self:'self'}[gardenRule(skill)?.target];
}
export function gardenMaxHp(base,ally){
  const rate=Object.values(ally?.masterEffects??{}).reduce((sum,e)=>sum+(e.gardenHp??0),0);
  return rate>0?Math.max(1,Math.floor(base*(1+Math.min(1,rate)))):base;
}
export function usefulGardenTarget(b,skill,target){
  return !gardenRule(skill)?.cultivate||Object.values(b.allies[target]?.masterEffects??{}).some(e=>e.regen&&e.remaining>0);
}
export function gardenBlock(b,actor,skill){
  const r=gardenRule(skill);
  if(r?.cultivate&&!b.allies.some((_,i)=>usefulGardenTarget(b,skill,i)))return '継続回復中の味方がいない';
  if(r?.extend&&!b.allies.some(a=>Object.values(a.masterEffects??{}).some(e=>e.gardenMeal&&e.source===actor&&e.remaining<e.gardenMeal.cap)))return '延長できる料理効果がない';
  if(r?.reserveHeal&&b.gardenMealQueue?.some(q=>q.actor===actor&&q.id===skill.id))return 'この料理は配膳を予約済み';
  return '';
}
export function applyGardenSkill(game,b,actor,skill,target,action,cm,ctx){
  const r=gardenRule(skill);
  if(!r?.target)return;
  const own=b.allies[actor], value=key=>gardenValue(ctx.passives,key);
  const allies=game.party.flatMap((_,i)=>ctx.eligible(i)?[i]:[]);
  const enemies=b.enemies.flatMap((_,i)=>ctx.enemyEligible(i)?[i]:[]);
  const receivers=r.target==='party'?(own.masterEffects?.gardenMealPrep?.divided&&['V2-cook-A03','V2-cook-A04'].includes(skill.id)?[target,action.secondaryTarget]:allies):r.target==='ally'?[target].filter(t=>allies.includes(t)):r.target==='self'?[actor]:[];
  const foes=r.target==='enemy_all'||r.status?.all?enemies:r.target==='four_enemies'
    ? [...new Set(action.targets?.length?action.targets:[target])].filter(t=>enemies.includes(t)).slice(0,4)
    : [target].filter(t=>enemies.includes(t));
  const prep=own.masterEffects?.gardenMealPrep;
  const mealStrength=1+(!skill.isFinal&&r.meal&&prep?prep.rate+value('preparedMealPower'):0);
  const mealTurns=r.meal?Math.floor(value('mealTurns')):0;
  const grant=(t,key,e)=>ctx.grant(t,key,{source:actor,skillId:skill.id,...e});
  if(r.prep)grant(actor,'gardenMealPrep',{rate:r.prep*cm,remaining:1});
  if(r.beast)grant(actor,'gardenBeast',{values:{def:r.beast.def*cm},remaining:r.beast.turns});
  if(r.cultivate)for(const t of receivers){
    const old=b.allies[t].masterEffects?.gardenCultivate;
    if(old) old.remaining=Math.min(6,old.remaining+r.cultivate.turns);
    else grant(t,'gardenCultivate',{gardenCultivate:r.cultivate.rate*cm,remaining:r.cultivate.turns});
  }
  if(r.extend)for(const t of receivers)for(const e of Object.values(b.allies[t].masterEffects??{}))
    if(e.gardenMeal&&e.source===actor)e.remaining=Math.min(e.gardenMeal.cap,e.remaining+Math.floor(r.extend*mealStrength));
  for(const t of receivers){
    const effects=b.allies[t].masterEffects;
    if(r.heal)ctx.heal(t,ctx.healing(r.heal)*mealStrength);
    if(skill.effect.f2==='V2-druid-A06'&&effects.gardenCultivate)ctx.heal(t,ctx.healing(.25));
    if(skill.effect.f2==='V2-cook-A02'){
      const old=Object.values(effects).find(e=>e.source===actor&&e.gardenMeal&&!e.f2Extended);
      if(old){old.f2Extended=true;old.remaining++;}
    }
  }
  if(r.reserveHeal){
    b.gardenMealQueue??=[];
    b.gardenMealQueue.push({actor,id:skill.id,round:b.round+1,amount:ctx.healing(r.reserveHeal)*mealStrength});
  }
  for(const [name,def] of [['buff',r.buff],['resist',r.resist],['regen',r.regen]])if(def)for(const t of receivers){
    const time=def.turns+mealTurns+(name==='regen'?Math.min(2,value('regenTurns')):0);
    const meal=r.meal?{gardenMeal:{cap:2*time}}:{};
    const values=name==='buff'?Object.fromEntries(Object.entries(def.values).filter(([k])=>k!=='hp').map(([k,v])=>[k,v*mealStrength*cm])):{};
    const hp=name==='buff'&&def.values.hp;
    const regen=name==='regen'?{regen:{trigger:'end',amount:ctx.healing(def.m)*mealStrength,garden:true,seed:r.seed?{step:ctx.healing(r.seed.step),max:r.seed.extensions,count:0}:null}}:{};
    const resist=name==='resist'?{statusResist:{statuses:def.statuses,rate:def.rate*mealStrength*cm}}:{};
    const hpBuff=hp?{gardenHp:hp*mealStrength*cm*(1+value('maxHpBuff'))}:{};
    grant(t,skill.id,{remaining:time,values,...meal,...regen,...resist,...hpBuff});
  }
  for(const t of foes){
    const mark=b.enemies[t].gardenMarks?.[actor]?.remaining>0;
    const seed=b.allies.some(a=>Object.values(a.masterEffects).some(v=>v.regen&&v.source===actor));
    const plus=skill.effect.f2==='V2-druid-A05'&&seed?.2:skill.effect.f2==='V2-hexer-A06'&&mark?.25:mark?(r.markedStatusBonus??0):0;
    if(r.status)ctx.status(t,r.status.id,Math.min(1,r.status.rate+plus),r.status.turns);
    if(r.debuff&&ctx.roll(t,r.debuff.rate)){
      const enemy=b.enemies[t];enemy.masterDebuffs??={};
      for(const [stat,rate] of Object.entries(r.debuff.values)){
        const key=skill.id+':'+stat;
        const amount=(rate+(mark&&skill.effect.f2==='V2-hexer-A07'?.05:0))*cm*(1+value('debuffPower')),turns=r.debuff.turns+value('debuffTurns');
        putMasterDebuff(b,enemy,skill.id,key,stat,amount,turns);
      }
    }
    if(r.mark){
      const enemy=b.enemies[t];enemy.gardenMarks??={};
      const amount=ctx.mag()*r.mark.m*cm*(1+value('markPower')+value('dotPower'));
      const old=enemy.gardenMarks[actor];
      const branch=action.variant==='branch';
      if(branch||old?.branch||!old||amount>=old.amount)enemy.gardenMarks[actor]={amount:amount*(branch?.75:1),remaining:branch?3:Math.max(r.mark.turns,old?.remaining??0),id:skill.id,branch};
    }
  }
}

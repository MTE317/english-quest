import {gearDef,maxHp,offhandWeapon} from './character.js?v=enemy-redesign-runtime-3';
import {grantMasterEffect,masterTags,passiveRules} from './job-combat.js?v=enemy-redesign-runtime-3-skill-fixed-1';

export const legendFirst=s=>s?.effect?.rules?.legendFirst;
const passives=(data,m)=>m.skillRefreshVersion>=14?passiveRules(data,m).flatMap(rule=>rule.legendFirst?[rule.legendFirst]:[]):[];
export const legendValue=(data,m,key)=>passives(data,m).reduce((n,rule)=>n+(rule[key]??0),0);
const weapon=s=>s?.kind==='attack'&&s.effect?.base==='weapon';
const spell=s=>s?.kind==='attack'&&s.effect?.base==='mag';
const reactive=s=>masterTags(s).some(tag=>['reaction','trap','followup'].includes(tag));
const alive=(g,b,t)=>g.party[t]?.hp>0&&!b.allies[t]?.statuses?.petrify;
const ko=(g,t)=>g.party[t]?.hp===0;
const living=(g,b)=>g.party.flatMap((_,i)=>alive(g,b,i)?[i]:[]);
const low=(data,g,b,t)=>alive(g,b,t)&&g.party[t].hp<=maxHp(data,g.party[t])*.3;
const direct=(b,i,s)=>b.voluntaryActor===i&&b.allies[i].advancedAction?.executed&&!reactive(s);
export const legendTarget=s=>legendFirst(s)?.target;
export function legendTargetBlock(data,g,b,i,s,t){
  const r=legendFirst(s);if(!r?.target)return '';
  if(r.target==='ally'){
    if(!alive(g,b,t))return '生存中の味方を選ぶ';
    if(r.cover&&i===t)return '自分以外の味方を選ぶ';
    if(r.heal&&(g.party[t].hp>=maxHp(data,g.party[t])||b.allies[t].statuses?.curse))return '回復できる味方を選ぶ';
  }
  if(r.target==='ko_ally'&&!ko(g,t))return '戦闘不能の味方を選ぶ';
  return '';
}
export function legendBlock(data,g,b,i,s){
  const r=legendFirst(s);if(!r?.target)return '';
  const a=b.allies[i], kind=r.target;
  if(kind==='ko_ally'&&!g.party.some(m=>m.hp===0))return '戦闘不能の味方がいない';
  if(kind==='ally'&&!living(g,b).some(t=>!legendTargetBlock(data,g,b,i,s,t)))return '有効な味方がいない';
  if(r.counter&&a.masterCounter?.skillId===s.id&&!a.masterCounterUsed)return '反撃を準備済み';
  return '';
}
export function firstLegendMpSave(data,m,s,b,i){
  return b?.allies[i]?.legendChain?.id===s.id&&weapon(s)&&!s.isFinal?legendValue(data,m,'sameSave'):0;
}
export function firstLegendMpCost(data,m,s,b,i,cost){
  if(!cost||s.isFinal||m.skillRefreshVersion<14)return cost;
  const rate=(spell(s)?legendValue(data,m,'paidSurcharge'):0)
    +(s.effect?.base==='mag'||masterTags(s).includes('magic')?b?.allies[i]?.legendForm?.mp??0:0);
  return cost+Math.ceil(cost*rate);
}
export function legendDamage(data,g,b,i,t,s){
  const r=legendFirst(s)??{},m=g.party[i],a=b.allies[i];
  if(!direct(b,i,s))return {bonus:0,scale:1};
  if(!s&&!a.advancedAction.selectedNormal)return {bonus:0,scale:1};
  if(s&&s.kind!=='attack')return {bonus:0,scale:1};
  const hasKo=g.party.some((x,j)=>j!==i&&x.hp===0);
  const hasLow=g.party.some((x,j)=>j!==i&&low(data,g,b,j));
  const currentChain=a.legendChain?.id===s?.id?(a.legendChain?.count??0):0;
  const isWeapon=weapon(s)||!s&&a.advancedAction.selectedNormal===true;
  const main=m.equip?.weapon&&gearDef(data,m.equip.weapon);
  const isDual=isWeapon&&offhandWeapon(data,m);
  let bonus=(b.round===1?legendValue(data,m,'first'):0)+(hasKo?legendValue(data,m,'whenKo'):0)
    +(hasLow?legendValue(data,m,'whenLow'):0);
  let scale=1;
  if(isWeapon){
    bonus+=a.legendCoverTicket??0;
    if(currentChain&&['sword','katana'].includes(main?.kind))bonus+=legendValue(data,m,'swordDamage');
    if(isDual)bonus+=legendValue(data,m,'dualDamage');
    if(!s)bonus+=legendValue(data,m,'normal');
    if(s&&!s.isFinal)scale*=1-legendValue(data,m,'activePenalty');
    if(s&&!s.isFinal&&a.legendPreparation&&a.legendPreparation.clock!==b.actionClock)scale*=a.legendPreparation.scale;
    bonus+=currentChain*legendValue(data,m,'sameDamage');
    const repeats=a.legendChain?.count??0;
    scale*=s?.id==='V2-sword_saint-U01'?[1,1.25,1.5,2][repeats]:1+currentChain*(r.sameRank??0)+repeats*(r.anyRank??0);
    if(hasLow&&r.lowMultiplier)scale*=r.lowMultiplier;
    if((hasLow||hasKo)&&r.criticalPartyMultiplier)scale*=r.criticalPartyMultiplier;
    if(r.unactedMultiplier&&b.enemies[t]?.lastOpportunityRound!==b.round)scale*=r.unactedMultiplier;
    a.legendUsedWeapon=true;
  }
  if(spell(s)){
    bonus+=a.legendForm?.attack??0;
    if(!s.isFinal&&(data.skills.get(s.id)?.mp??0)>=18)bonus+=legendValue(data,m,'costlyMagic');
    if(!s.isFinal&&a.advancedAction.mpPaid>0)bonus+=legendValue(data,m,'paidMagic');
  }
  return {bonus,scale};
}
export function legendFinish(data,g,b,i,s,voluntary){
  if(g.party[i].skillRefreshVersion<14)return;
  const a=b.allies[i],used=a.legendUsedWeapon;
  delete a.legendUsedWeapon;
  if(a.legendForm&&a.legendForm.clock!==b.actionClock&&--a.legendForm.turns<=0)delete a.legendForm;
  if(a.legendPreparation&&a.legendPreparation.clock!==b.actionClock)delete a.legendPreparation;
  if(used)delete a.legendCoverTicket;
  const previous=a.legendChain;
  if(voluntary&&used&&weapon(s)&&!s.isFinal&&s.id!=='V2-sword_saint-A90'){
    a.legendChain={id:s.id,count:Math.min(3,previous?.id===s.id?previous.count+1:1)};
    const cut=legendValue(data,g.party[i],'sameCut');
    if(previous?.id===s.id&&cut)grantMasterEffect(b,i,'legend-repeat-cut',{values:{cut},remaining:1,grantedClock:b.actionClock,source:i});
  }else delete a.legendChain;
}
export function legendOnCover(data,g,b,actor,cover){
  if(!cover?.legendFirst)return;
  const rate=legendValue(data,g.party[actor],'coverStrike');
  if(rate>0)b.allies[actor].legendCoverTicket=rate;
}
export function runLegendFirst(data,g,b,i,s,t,cm,ctx){
  const r=legendFirst(s);if(!r?.target)return false;
  const a=b.allies[i];
  if(r.cover)a.masterCover={legendFirst:true,target:'selected',targetIndex:t,rate:cm,physical_only:false,remaining:3,grantedClock:b.actionClock};
  if(r.heal)ctx.heal(t,r.heal);
  if(r.revive)ctx.revive(t,r.revive);
  if(r.shield||r.magicShield){
    for(const j of r.target==='allies'?living(g,b):[t])
      ctx.shield(j,(r.shield||r.magicShield)*(low(data,g,b,j)?r.allyLowMultiplier??1:1),Boolean(r.magicShield));
  }
  if(r.fear)ctx.status(t,'fear',r.fear);
  if(r.doom&&!b.enemies[t].boss)ctx.status(t,'doom',r.doom);
  if(r.form)a.legendForm={attack:r.form.attack*cm,mag:(r.form.mag??0)*cm,mp:r.form.mp,turns:3,clock:b.actionClock};
  if(r.counter){a.masterCounter={m:r.counter*cm,f2Sword:true,element:'slash',once:true,direct:true,untilHit:true,limit:1,skillId:s.id};a.masterCounterUsed=false;}
  if(r.prepare)a.legendPreparation={scale:1+(r.prepare-1)*cm,clock:b.actionClock};
  if(r.focus||r.cut)grantMasterEffect(b,i,s.id,{values:r.focus?{hit:r.focus*cm,crt:r.focus*cm}:{cut:(r.cut+(a.f2Repeat?.15:0))*cm},
    source:i,skillId:s.id,remaining:3,grantedClock:b.actionClock});
  return true;
}

// Local skill-refresh effects. Deliberately independent of old legendary job IDs.
export const sovereignRule=s=>s?.effect?.rules?.sovereign;
export const sovereignTarget=s=>({self:'self',ally:'ally',party:'allies'}[sovereignRule(s)?.target]);
export const sovereignValue=(passives,key)=>passives.reduce((n,p)=>n+(p.sovereign_passive?.[key]??0),0);
export const sovereignMax=(passives,key)=>Math.max(0,...passives.map(p=>p.sovereign_passive?.[key]??0));
export const sovereignPhysical=el=>['slash','pierce','blunt'].includes(el);
export const sovereignMagic=s=>s?.kind==='attack' && s.effect?.base==='mag'
  && !s.effect?.rules?.proxy_attack && !s.effect?.tags?.some(t=>['followup','reaction','trap'].includes(t));
export const sovereignWeapon=s=>!s||s.kind==='attack'&&s.effect?.base==='weapon'
  && !s.effect?.rules?.proxy_attack&&!s.effect?.tags?.some(t=>['followup','reaction','trap'].includes(t));
const effects=u=>Object.values(u.masterEffects??{}).filter(x=>x.remaining>0);
export const sovereignEffects=(u,key)=>effects(u).reduce((n,e)=>n+(e[key]??0),0);
const elementSwitch=(history,el)=>!!history?.length && !!el && !history.includes(el);
export function sovereignMagicAction(unit,skill){
  const rule=sovereignRule(skill);
  const current=skill.effect.element??skill.elements?.[0]??'none';
  const override=unit.sovereignNextElement;
  const original=skill.elements?.length?skill.elements:[current];
  const elements=override?[override]:rule?.combine
    ? [...new Set([...(unit.sovereignLastMagic??[]),current])].filter(x=>x!=='none')
    : [...new Set(original)];
  return {elements:elements.length?elements:['none'],switched:elementSwitch(unit.sovereignLastMagic,override??current)};
}
export function sovereignDefense(target,element,passives,partyPassive=0){
  const memory=target.sovereignLastMagic?.includes(element)?sovereignValue(passives,'historyResist'):0;
  return {elementResist:memory,physicalCut:sovereignPhysical(element)?partyPassive+sovereignEffects(target,'sovereignPhysicalCut'):0};
}
export function sovereignSupportBlock(game,b,i,skill,target,ctx){
  const r=sovereignRule(skill);
  if(!r)return '';
  const allies=game.party, up=t=>allies[t]?.hp>0&&!ctx.petrified(t);
  const down=t=>allies[t]?.hp===0&&!ctx.petrified(t);
  if(r.target==='ally'&&target!=null){
    if(r.cure?!allies[target]?.hp:!up(target))return '生存中の味方を選ぶ';
    if(r.cure&&!ctx.curable(target).length)return '治療できる状態異常がない';
    if((r.elementShield||r.shield)&&!ctx.shieldRoom(target))return '防護は上限に達している';
  }
  if(r.revive&&!r.healLiving){
    if(r.target==='party'&&!allies.some((_,t)=>down(t)))return '蘇生できる味方がいない';
    if(skill.kind==='revive'&&target!=null&&!down(target))return '戦闘不能の味方を選ぶ';
  }
  if(r.ward&&b.sovereignWardUsed)return 'この戦闘の護符を使用済み';
  return '';
}
export function applySovereignSupport(game,b,i,s,target,element,cm,ctx){
  const r=sovereignRule(s),a=b.allies[i];
  if(!r || !(r.target||r.revive))return false;
  const party=game.party.flatMap((m,t)=>m.hp>0&&!ctx.petrified(t)?[t]:[]);
  const dead=game.party.flatMap((m,t)=>m.hp<=0&&!ctx.petrified(t)?[t]:[]);
  const buff=(t,key,o,n=3)=>ctx.grant(t,key,{...o,remaining:n});
  if(r.elementShield)ctx.shield(target,r.elementShield,element);
  if(r.shield)ctx.shield(target,r.shield);
  if(r.cure)ctx.cure(target);
  if(r.magicMp)buff(i,s.id,{sovereignMagicMp:r.magicMp*cm});
  if(r.override)a.sovereignNextElement=element;
  if(r.revive){
    for(const t of r.target==='party'?dead:[target])ctx.revive(t,r.revive+ctx.passive(i,'revive'));
    if(r.healLiving)for(const t of party)ctx.heal(t,r.healLiving);
  }
  if(r.ward)buff(target,s.id,{sovereignWard:Math.min(1,r.ward+ctx.passive(i,'wardHp'))});
  if(r.groupWard)for(const t of [...party,...dead])buff(t,s.id,{sovereignImmortal:true});
  if(r.healingReceived)for(const t of party)buff(t,s.id,{sovereignHealReceived:r.healingReceived*cm});
  if(r.weaponDamage)for(const t of party)buff(t,s.id,{sovereignWeaponDamage:r.weaponDamage*cm});
  if(r.nextWeapon)buff(target,s.id,{sovereignNextWeapon:r.nextWeapon*cm,untilDirect:true},1);
  if(r.physicalCut)for(const t of party)buff(t,s.id,{sovereignPhysicalCut:r.physicalCut*cm});
  return true;
}

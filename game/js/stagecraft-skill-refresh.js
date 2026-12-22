// Isolated payloads for the refreshed puppet, decoy and RPG critical-game skills.
export const stagecraftRule=skill=>skill?.effect?.rules?.stagecraft;
export const stagecraftValue=(passives,key)=>passives.reduce((sum,p)=>sum+(p.stagecraft_passive?.[key]??0),0);
export const stagecraftTarget=skill=>({self:'self',ally:'ally',party:'allies',enemy:'enemy'}[stagecraftRule(skill)?.target]);
export const activeDevice=unit=>Boolean(unit?.hp>0&&unit.remaining>0);
export const directStagecraftAttack=skill=>!skill||skill.kind==='attack'&&!(skill.effect.tags??[]).some(t=>['reaction','trap','followup'].includes(t));
export function stagecraftBlock(b,actor,skill,eligibleGamble){
  const r=stagecraftRule(skill),a=b.allies[actor];
  if(!r)return '';
  if((r.puppetAttack||r.stance||r.guard||r.puppetShield||r.toggle||r.repair==='puppet')&&!activeDevice(a.puppet))return '人形が必要';
  if((r.decoyMove||r.decoyBurst||r.lure||r.repair==='decoy')&&!activeDevice(a.decoy))return '囮が必要';
  if(r.repair && a[r.repair].hp>=a[r.repair].maxHp)return '耐久が満タン';
  if(r.insurance && !eligibleGamble)return '対応する賭け技能を装着してください';
  if(r.insurance && a.stagecraftInsurance)return '保険札はすでに有効';
  return '';
}
export function stagecraftTargetBlock(b,actor,skill,target,eligible){
  const r=stagecraftRule(skill);
  if(r?.target==='ally'&&!eligible)return '生存中の味方を選んでください';
  if(r?.decoyMove&&b.allies[actor].decoy?.target===target)return '別の味方を選んでください';
  return '';
}
export function applyStagecraft(b,actor,skill,target,cm,ctx){
  const r=stagecraftRule(skill),a=b.allies[actor];
  if(!r?.target)return;
  const value=key=>stagecraftValue(ctx.passives,key);
  const device=(type,rate,turns)=>{
    const maxHp=Math.max(1,Math.floor(ctx.maxHp*rate*(1+value(type+'Hp')+(type==='puppet'&&ctx.passives.some(r=>r.f2Puppet)?.15:0))*cm));
    return {stagecraft:true,hp:maxHp,maxHp,remaining:turns,grantedClock:b.actionClock,
      placedClock:b.actionClock,...(type==='puppet'?{stance:'attack'}:{target:actor,uses:1})};
  };
  if(r.summon)a[r.summon]=device(r.summon,r.hp,r.turns);
  if(r.ultimatePuppet){
    const u=r.ultimatePuppet;
    const old=activeDevice(a.puppet)?a.puppet:null;
    if(old){old.hp=old.maxHp;old.remaining=u.turns;old.grantedClock=b.actionClock;}
    else a.puppet=device('puppet',u.hp,u.turns);
    a.puppet.stagecraftEmpower={attack:u.attack*cm,guardCut:u.guardCut*cm,remaining:u.turns,grantedClock:b.actionClock};
  }
  if(r.stance||r.toggle){
    const p=a.puppet;
    if(r.stance==='guard')p.hp=Math.min(p.maxHp,p.hp+Math.round(p.maxHp*.15));
    p.stance=r.stance??(p.stance==='guard'?'attack':'guard');
    p.stagecraftStance=p.stance==='guard'?{remaining:r.stanceTurns??p.remaining,grantedClock:b.actionClock}:null;
  }
  if(r.guard)a.puppet.stagecraftGuard={target,remaining:r.guard,placedClock:b.actionClock,grantedClock:b.actionClock};
  if(r.decoyMove)a.decoy.target=target;
  if(r.puppetRestore && activeDevice(a.puppet)){
    const p=a.puppet, restored=Math.min(p.maxHp-p.hp,Math.round(p.maxHp*r.puppetRestore));
    p.hp+=restored;
    if(restored)ctx.log(`人形の耐久が ${restored} 回復`);
  }
  if(r.repair){
    const d=a[r.repair], restored=Math.max(0,Math.min(d.maxHp-d.hp,Math.round(ctx.healing(r.repairM)*(1+value('repair')))));
    d.hp+=restored;
    if(d.stance==='guard'&&skill.effect.f2==='V2-puppeteer-A05')d.f2Protect=true;
    if(restored)ctx.log(`${r.repair==='puppet'?'人形':'囮'}の耐久が ${restored} 回復`);
  }
  if(r.insurance)a.stagecraftInsurance={floor:r.insurance*cm};
  if(r.lure&&ctx.status(target,'taunt',r.lure.rate,r.lure.turns))
    b.enemies[target].statuses.taunt.actor=a.decoy.target;
  for(const spec of r.statusAll??[])for(const t of ctx.enemies)ctx.status(t,spec.id,spec.rate,spec.turns);
  const shield=r.puppetShield??r.shield;
  if(shield)for(const i of ctx.allies)ctx.shield(i,shield,r.shieldTurns);
}
export function tickStagecraft(a,clock,voluntary,targetGuardDuration=false){
  const step=e=>e&&(e.grantedClock!==clock||!voluntary)&&--e.remaining<=0;
  if(a.decoy?.stagecraft&&step(a.decoy))delete a.decoy;
  const p=a.puppet;
  if(p?.stagecraft){
    if(step(p.stagecraftStance)){p.stance='attack';delete p.stagecraftStance;}
    if(!targetGuardDuration&&step(p.stagecraftGuard))delete p.stagecraftGuard;
    if(step(p.stagecraftEmpower))delete p.stagecraftEmpower;
  }
}
export function stagecraftRoll(r,{luck,added=0,failureDamage=0,insurance=0,roll}){
  const chance=Math.max(0,Math.min(r.cap,r.chance+luck+added));
  const won=roll(chance);
  return {won,chance,multiplier:won?r.win:Math.max(r.fail*(1+failureDamage),insurance)};
}

// Placement-specific candidate filters and serialized counters.
export const extraCReady=['E036','E038','E042','E041','E035','E060','E062','E115','E009','E105','E055','E110'];
const ash=e=>['E036','E038'].includes(e?.redesignBossPlacement);
const zaig=e=>e?.redesignBossPlacement==='E041';
const zBasic='雷角突き', discharge='雷角の震天';
const aster=e=>e?.redesignBossPlacement==='E042';
const state=e=>e.redesignExtraC??={};
const select=(o,n)=>o.filter(x=>x.skill.name===n);
const ashCharge='灰翼炎嵐', sweep='薙ぎ払い打撃', claw='灰翼の爪';
const gravity='昇降機の重力波', pike='昇降塔の押槍';
const lufGuard='書護の守勢', lufBarrier='守護の障壁', lufTorrent='聖典の奔流';
const rain='星泉の光雨', bolt='光弾', decisive='星泉の光雨・決戦';
export function applyExtraC(enemy){
 if(enemy.redesignBossPlacement==='E110'&&!enemy.redesignBossInitialAllies?.length){
  enemy.skillProfile.skills.push({id:enemy.monsterId+'_solo_ward',name:lufGuard,
    kind:'buff',type:'magic',magic:true,element:'none',targets:'self',weight:1,mp:0,
    cooldown:0,maxUses:1,stat:'res',rate:.15,turns:0});
 }
 if(enemy.redesignBossPlacement==='E055'){
  enemy.skillProfile.skills.push({id:enemy.monsterId+'_gravity_disrupt',name:gravity,
    kind:'speedDisrupt',type:'magic',magic:true,element:'none',targets:1,weight:1,mp:3,
    cooldown:0,maxUses:1,when:{fromRound:2}});
 }
 if(!aster(enemy))return;
 const s=enemy.skillProfile.skills.find(s=>s.name===bolt);
 if(s)s.targets=1;
 enemy.skillProfile.skills.push({id:enemy.monsterId+'_silence_fallback',name:'星泉の牽制',
   kind:'attack',type:'physical',magic:false,basic:false,element:'none',power:.45,mp:0,cooldown:0,targets:1,weight:1});
}
export function extraCChoice(b,i,options){
 const e=b.enemies[i];
 if(e.redesignBossBattle==='E009'){
  if(e.redesignBossPlacement!=='E009'){
   const support=({m04_007:'骨盾の構え',cursed_idol:'闇鏡'})[e.monsterId];
   if(b.round===1)options=options.filter(o=>!(o.skill.kind==='attack'&&(o.skill.targets==='all'||o.skill.targets>1)));
   const available=select(options,support);
   return available.length?available:options;
  }
  const single=select(options,'荊冠の一閃');
  const living=b.enemies.filter((u,j)=>j!==i&&u.hp>0&&!u.statuses?.petrify&&!u.retired).length;
  const s=e.redesignExtraC??{};
  if(b.round===1)return single.map(o=>({...o,skill:{...o.skill,targets:s.crownOpening?1:'all'}}));
  if(!s.crownFirst&&b.round>=2){
   const first=select(options,'王墓砕き');
   if(first.length)return first.map(o=>({...o,skill:{...o.skill,cooldown:0}}));
  }
  if(s.crownFirst&&!s.crownSecond&&b.round>=3&&living<=2&&e.hp/e.maxHp<=.55){
   const next=select(options,'夜冠の奔流');
   if(next.length)return next;
  }
  if(living>=3&&s.crownPatternRound!==b.round&&!e.redesignCharge){
   const alternating=select(options,s.crownPattern==='黒冠の勅令'?'荊鎖':'黒冠の勅令');
   if(alternating.length)return alternating;
  }
  return single.map(o=>({...o,skill:{...o.skill,targets:1}}));
 }
 if(e.redesignBossPlacement==='E110'){
  const s=e.redesignExtraC??{};
  const prelude=select(options,e.redesignBossInitialAllies?.length?lufBarrier:lufGuard);
  if(!s.lufSupportRound&&prelude.length)return prelude;
  const charge=select(options,lufTorrent);
  if(s.lufSupportRound===b.round-1&&charge.length)return charge;
  return options.filter(o=>![lufGuard,lufBarrier,lufTorrent].includes(o.skill.name));
 }
 if(e.redesignBossPlacement==='E055'){
  const s=e.redesignExtraC??{}, round=b.round;
  if(round===1&&!e.redesignBossState?.roundCount)return select(options,pike);
  if(round===2){
   const wave=select(options,gravity);
   if(wave.length)return wave;
  }
  if(s.gravityHitRound===round&&s.gravitySerial===e.redesignBossState?.serial){
   const next=select(options,pike).filter(o=>o.targets?.includes(s.gravityTarget));
   if(next.length)return next.map(o=>({...o,targets:[s.gravityTarget],skill:{...o.skill,targets:1}}));
  }
  return options.filter(o=>o.skill.name!==gravity);
 }
 if(e.redesignBossPlacement==='E105'){
  const s=e.redesignExtraC??{}, bs=e.redesignBossState??{}, r=b.round;
  const seal='刻の封鎖', collapse='時の崩落', wave='停止の波', finger='静止の指先';
  if(b.round===1&&!bs.roundCount)return select(options,seal);
  const ordinary=options.filter(o=>o.skill.name!==collapse&&(o.skill.name!==wave||s.enrosCollapseRound!==r));
  const previous=s.enrosAttempt;
  if(previous&&previous.serial===bs.serial){
   if(previous.stunned){
    const next=select(ordinary,finger).map(o=>({...o,targets:o.targets?.filter(t=>t!==previous.target)})).filter(o=>o.targets?.length);
    if(next.length)return next;
   }else if(s.enrosWaveRound!==r){
    const next=select(options,collapse);
    if(next.length)return next;
   }
  }
  return ordinary;
 }
 if(ash(e)){
  const s=e.redesignExtraC??{};
  if(e.charge||s.ashPending)return select(options,claw);
  if(!s.ashResolved){
   if(!s.ashSweep&&select(options,sweep).length&&b.round>1)return select(options,sweep);
   const charge=select(options,ashCharge);
   if(charge.length)return charge;
   if(s.ashSweep)return select(options,claw);
   return options.filter(o=>[claw,sweep].includes(o.skill.name));
  }
  if(s.ashMiss){
   // Consume the skip only at a real action; an unavailable sweep does not consume it.
   const basic=select(options,claw);
   if(select(options,sweep).length&&basic.length)return basic.map(o=>({...o,skill:{...o.skill,extraCSkipSweep:true}}));
  }
  return options;
 }
 if(zaig(e)){
  const s=e.redesignExtraC??{}, r=b.round;
  if(s.zReady===r){
   const next=select(options,discharge);
   if(s.zSpent!==r&&next.length)return next.map(o=>({...o,skill:{...o.skill,power:s.zWeak?.72:1.22}}));
   return select(options,zBasic);
  }
  return options.filter(o=>o.skill.name!==discharge);
 }
 if(aster(e)){
  const s=e.redesignExtraC??{};
  if(e.statuses?.silence)return select(options,'星泉の牽制');
  options=options.filter(o=>o.skill.name!=='星泉の牽制');
  if(s.rainPending)return select(options,bolt);
  if(!s.rainResolved){
   const charge=select(options,rain);
   if(s.stars>=2&&charge.length)return charge;
   const basics=select(options,bolt);
   if(basics.length)return basics;
   // During silence the normal battle fallback supplies the weak physical attack.
   return options.filter(o=>!o.skill.magic&&o.skill.kind==='attack');
  }
  return options.filter(o=>o.skill.name!==rain&&(o.skill.name!==decisive||b.round>s.rainResolved));
 }
 return null;
}
export function extraCRecord(b,i,skill,{charge=false}={}){
 const e=b.enemies[i];if(!skill)return;
 if(e.redesignBossPlacement==='E009'&&!charge){
  const s=state(e);
  if(b.round===1&&skill.name==='荊冠の一閃')s.crownOpening=true;
  if(skill.name==='王墓砕き')s.crownFirst=true;
  if(skill.name==='夜冠の奔流')s.crownSecond=true;
  if(['黒冠の勅令','荊鎖'].includes(skill.name)){s.crownPattern=skill.name;s.crownPatternRound=b.round;}
 }
 if(e.redesignBossPlacement==='E110'&&!charge&&[lufBarrier,lufGuard].includes(skill.name))state(e).lufSupportRound=b.round;
 if(e.redesignBossPlacement==='E105'&&!charge){
  const s=state(e);
  if(skill.name==='刻の封鎖')s.enrosAttempt={serial:(e.redesignBossState.serial??0)+1};
  if(skill.name==='停止の波')s.enrosWaveRound=b.round;
  if(skill.name==='時の崩落')s.enrosCollapseRound=b.round;
 }
 if(ash(e)){
  const s=state(e);
  if(skill.name===sweep)s.ashSweep=true;
  if(skill.name===ashCharge){
   if(charge){s.ashResolved=true;s.ashPending=false;}
   else s.ashPending=true;
  }
  if(skill.extraCSkipSweep)s.ashMiss=false;
 }
 if(zaig(e)&&skill.name===discharge&&!charge)state(e).zSpent=b.round;
 if(aster(e)){
  const s=state(e);
  if(skill.name===bolt&&!s.rainPending&&!s.rainResolved&&s.starRound!==b.round){
   s.starRound=b.round;s.stars=Math.min(2,(s.stars??0)+1);
  }
  if(skill.name===rain&&!charge)s.rainPending=true;
 }
}
export function extraCFinish(b,i,skill,{charge=false}={}){
 const e=b.enemies[i];
 if(aster(e)&&charge&&skill?.name===rain){
  const s=state(e);s.stars=0;s.rainResolved=b.round;s.rainPending=false;
 }
}
export function extraCEnemyHit(b,i,skill,{landed=false}={}){
 const e=b.enemies[i];
 if(zaig(e)&&skill?.name===zBasic&&landed){
  const s=state(e);
  if(s.zReady!==b.round&&s.zReady!==b.round+1){s.zReady=b.round+1;s.zWeak=false;}
 }
 if(ash(e)&&e.redesignExtraC?.ashResolved&&skill?.name===claw&&!landed)state(e).ashMiss=true;
}
export function extraCPlayerHit(b,i,{elements=[],element,damage=0,landed=true}={}){
 const e=b.enemies[i];
 if(zaig(e)&&landed&&damage>0&&(elements.includes('earth')||element==='earth')){
  const s=state(e);
  if(s.zReady>=b.round)s.zWeak=true;
 }
 if(!aster(e)||!landed||damage<=0||!(elements.includes('dark')||element==='dark'))return;
 const s=state(e),action=b.redesignPlayerActions??0;
 if(s.darkAction===action)return;
 s.darkAction=action;s.stars=Math.max(0,(s.stars??0)-1);
}
export function extraCCharge(b,i,skill){
 const e=b.enemies[i];
 if(e.redesignBossPlacement==='E110'&&skill.name===lufTorrent){
  const s=e.redesignExtraC??{}, guard=b.enemies[s.lufGuardTarget];
  if(s.lufBarrierBroken||guard?.hp<=0)return {...skill,targets:1};
 }
 if(!aster(e)||skill.name!==rain)return skill;
 const lights=e.redesignExtraC?.stars??0;
 return {...skill,...(lights===1?{power:skill.power*.75}:lights===0?{targets:1}: {})};
}

// The engine reports actual application, not merely whether the hit landed.
export function extraCStatusResult(b,i,skill,target,statusApplied){
 const e=b.enemies[i],attempt=e?.redesignExtraC?.enrosAttempt;
 if(e?.redesignBossPlacement==='E105'&&skill.name==='刻の封鎖'&&attempt?.serial===e.redesignBossState?.serial){
  attempt.target=target;attempt.stunned=statusApplied.includes('stun');
 }
}

export function extraCGravityResult(b,i,target){
 const e=b.enemies[i],s=state(e);
 s.gravityHitRound=b.round;s.gravitySerial=e.redesignBossState?.serial;s.gravityTarget=target;
 b.allies[target].redesignGravitySpeedRound=b.round+1;
}

export function extraCBarrierSetup(b,i,skill,target){
 const e=b.enemies[i], guard=b.enemies[target];
 if(e?.redesignBossPlacement!=='E110'||skill.name!==lufBarrier||target==null)return;
 state(e).lufGuardTarget=target;
 guard.redesignLufelisGuarder=i;
}
export function extraCBarrierBroken(b,target){
 const guard=b.enemies[target], e=b.enemies[guard?.redesignLufelisGuarder];
 if(e?.redesignBossPlacement!=='E110'||e.redesignExtraC?.lufGuardTarget!==target)return;
 state(e).lufBarrierBroken=true;
 delete guard.redesignLufelisGuarder;
}

// Placement-specific accepted roster sourced from data/world_enemy_redesign.json.
// Restores the authored target, power and effect; old tactical substitutes are not retained.
const raw = {"E007":[{"id":"basic","name":"巨牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.87,"weight":50,"mp":0,"cooldown":0},{"id":"rend","name":"裂牙","kind":"attack","type":"physical","element":"slash","targets":1,"power":1.16,"weight":25,"mp":3,"cooldown":1,"ailments":[{"id":"bleed","rate":0.36}]},{"id":"sweep","name":"谷砕きの薙ぎ払い","kind":"charge","type":"physical","element":"blunt","targets":"all","power":0.52,"weight":22,"mp":5,"cooldown":3,"when":{"fromRound":2},"release":"endOfNextRound","chargeGroup":"charge"},{"id":"howl","name":"咆哮","kind":"buff","type":"physical","targets":"self","weight":18,"mp":3,"cooldown":3,"selector":"self","when":{"unbuffedStat":"str"},"effect":{"stat":"str","rate":0.22,"duration":2}}],"E008":[{"id":"basic","name":"重斬","kind":"attack","type":"physical","element":"slash","targets":3,"power":0.817,"weight":65,"mp":0,"cooldown":0},{"id":"sweep","name":"横薙ぎ","kind":"attack","type":"physical","element":"slash","targets":"all","power":0.588,"weight":60,"mp":3,"cooldown":1},{"id":"guard","name":"重甲の構え","kind":"buff","type":"physical","targets":"self","weight":16,"mp":3,"cooldown":3,"selector":"self","when":{"unbuffedStat":"def"},"effect":{"stat":"def","rate":0.23,"duration":2}},{"id":"charge","name":"城門の断撃","kind":"charge","type":"physical","element":"slash","targets":"all","power":1.056,"weight":24,"mp":5,"cooldown":3,"when":{"fromRound":2},"release":"endOfNextRound","chargeGroup":"charge"}],"E011":[{"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":3,"power":0.541,"weight":65,"mp":0,"cooldown":0},{"id":"signature","name":"冥燭の夜","kind":"charge","type":"magic","element":"dark","targets":"all","power":0.764,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い闇弾","kind":"attack","type":"magic","element":"dark","targets":"all","power":0.39,"weight":60,"mp":3,"cooldown":1},{"id":"resolve","name":"決戦の構え","kind":"buff","type":"magic","targets":"self","stat":"mag","rate":0.22,"turns":3,"weight":22,"mp":3,"cooldown":3,"when":{"selfHpAtMost":55},"maxUses":1},{"id":"finisher","name":"冥燭の夜・決戦","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.608,"weight":30,"mp":3,"cooldown":2,"selector":"lowestHpRatio","when":{"selfHpAtMost":40}}],"E015":[{"id":"basic","name":"岩拳","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.762,"weight":65,"mp":0,"cooldown":0},{"id":"signature","name":"岩砕きの大拳","kind":"charge","type":"physical","element":"blunt","targets":1,"power":1.306,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","selector":"lowestHpRatio","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い斬撃","kind":"attack","type":"physical","element":"slash","targets":"all","power":0.653,"weight":60,"mp":3,"cooldown":1},{"id":"resolve","name":"決戦の構え","kind":"buff","type":"physical","targets":"self","stat":"str","rate":0.22,"turns":3,"weight":22,"mp":3,"cooldown":3,"when":{"selfHpAtMost":55},"maxUses":1},{"id":"finisher","name":"岩砕きの大拳・決戦","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.653,"weight":30,"mp":3,"cooldown":2,"selector":"lowestHpRatio","when":{"selfHpAtMost":40}}],"E025":[{"id":"basic","name":"潮翼の切り返し","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},{"id":"signature","name":"潮翼の暴風","kind":"charge","type":"magic","element":"wind","targets":"all","power":0.8,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い打撃","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.7,"weight":30,"mp":3,"cooldown":1}],"E026":[{"id":"basic","name":"潮翼の切り返し","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},{"id":"signature","name":"潮翼の暴風","kind":"charge","type":"magic","element":"wind","targets":"all","power":0.8,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い打撃","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.7,"weight":30,"mp":3,"cooldown":1}],"E028":[{"id":"basic","name":"沈門剣","kind":"attack","type":"physical","element":"slash","targets":"all","power":0.708,"weight":65,"mp":0,"cooldown":0},{"id":"signature","name":"沈門の破砕","kind":"charge","type":"physical","element":"blunt","targets":1,"power":1.5,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","selector":"lowestHpRatio","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い打撃","kind":"attack","type":"physical","element":"blunt","targets":"all","power":0.75,"weight":60,"mp":3,"cooldown":1},{"id":"resolve","name":"決戦の構え","kind":"buff","type":"physical","targets":"self","stat":"str","rate":0.22,"turns":3,"weight":22,"mp":3,"cooldown":3,"when":{"selfHpAtMost":55},"maxUses":1}],"E034":[{"id":"basic","name":"海王の三叉槍","kind":"attack","type":"physical","element":"pierce","targets":3,"power":0.875,"weight":65,"mp":0,"cooldown":0},{"id":"signature","name":"海王の大津波","kind":"charge","type":"magic","element":"water","targets":"all","power":1.056,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い打撃","kind":"attack","type":"physical","element":"blunt","targets":"all","power":0.66,"weight":60,"mp":3,"cooldown":1},{"id":"resolve","name":"決戦の構え","kind":"buff","type":"physical","targets":"self","stat":"str","rate":0.22,"turns":3,"weight":22,"mp":3,"cooldown":3,"when":{"selfHpAtMost":55},"maxUses":1},{"id":"finisher","name":"海王の大津波・決戦","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.75,"weight":30,"mp":3,"cooldown":2,"selector":"lowestHpRatio","when":{"selfHpAtMost":40}}],"E046":[{"id":"basic","name":"灰竜の爪","kind":"attack","type":"physical","element":"slash","targets":"all","power":0.623,"weight":65,"mp":0,"cooldown":0},{"id":"signature","name":"灰竜の紅蓮","kind":"charge","type":"magic","element":"fire","targets":"all","power":1.056,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い打撃","kind":"attack","type":"physical","element":"blunt","targets":"all","power":0.66,"weight":60,"mp":3,"cooldown":1},{"id":"resolve","name":"決戦の構え","kind":"buff","type":"physical","targets":"self","stat":"str","rate":0.22,"turns":3,"weight":22,"mp":3,"cooldown":3,"when":{"selfHpAtMost":55},"maxUses":1}],"E051":[{"id":"basic","name":"自律核の槍","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},{"id":"signature","name":"自律王の電磁砲","kind":"charge","type":"magic","element":"thunder","targets":"all","power":0.8,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い打撃","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.7,"weight":30,"mp":3,"cooldown":1}],"E052":[{"id":"basic","name":"封門の大刃","kind":"attack","type":"physical","element":"slash","targets":"all","power":0.708,"weight":65,"mp":0,"cooldown":0},{"id":"signature","name":"封門の黒波","kind":"charge","type":"magic","element":"dark","targets":"all","power":1.056,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い打撃","kind":"attack","type":"physical","element":"blunt","targets":"all","power":0.75,"weight":60,"mp":3,"cooldown":1},{"id":"resolve","name":"決戦の構え","kind":"buff","type":"physical","targets":"self","stat":"str","rate":0.22,"turns":3,"weight":22,"mp":3,"cooldown":3,"when":{"selfHpAtMost":55},"maxUses":1}],"E056":[{"id":"basic","name":"自律核の槍","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},{"id":"signature","name":"自律王の電磁砲","kind":"charge","type":"magic","element":"thunder","targets":"all","power":0.8,"weight":34,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},{"id":"sweep","name":"薙ぎ払い打撃","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.7,"weight":30,"mp":3,"cooldown":1}]};
export const extraAReleaseReady=new Set(Object.keys(raw));
const wrap=(e,s)=>({...structuredClone(s),id:e.monsterId+'_'+s.id,basic:s.id==='basic',magic:s.type==='magic',...(s.kind==='charge'?{maxUses:1,showTarget:true}:{} )});
const guardIds=new Set(['E028','E046']),electricIds=new Set(['E051','E056']),windIds=new Set(['E025','E026']);
export function applyExtraA(e,id){
 if(!raw[id])return;
 e.skillProfile.skills=raw[id].map(s=>wrap(e,s));
 if(guardIds.has(id))e.skillProfile.skills.push({id:e.monsterId+'_redesign_guard',name:'守勢',kind:'buff',type:'physical',magic:false,basic:false,targets:'self',stat:'def',rate:.1,turns:1,weight:1,mp:0,cooldown:0,maxUses:1,when:{}});
 if(['E007','E052'].includes(id))e.skillProfile.allowBasicWhileCharging=true;
}
const wide=s=>s.targets==='all'||Number(s.targets)>1;
const named=(o,name)=>o.filter(x=>x.skill.name===name);
const omit=(o,...names)=>o.filter(x=>!names.includes(x.skill.name));
const basic=o=>o.filter(x=>x.skill.basic);
const singleBasic=o=>basic(o).map(x=>({...x,skill:{...x.skill,targets:1}}));
const force=(o,name,fallback=basic(o))=>named(o,name).length?named(o,name):fallback;
const noWide=o=>o.flatMap(x=>wide(x.skill)?x.skill.basic?[{...x,skill:{...x.skill,targets:1}}]:[]:[x]);
function extra(e){return e.redesignBossExtraA??={};}
const actualResolution=e=>e.redesignBossExtraA?.resolvedRound;
const usedAt=(e,n,r)=>e.redesignBossState?.records?.[n]?.round===r;
const opening=(e,r,name,o)=>r===1&&e.redesignBossState?.round!==r?force(o,name):null;
const hp=e=>100*e.hp/e.maxHp;
const living=e=>e?.hp>0&&!e.statuses?.petrify&&!e.redesignRetired&&!e.fled;
export function extraAChoice(b,index,o){
 const e=b.enemies[index],id=e.redesignBossPlacement;if(!raw[id])return null;
 const r=b.round,s=extra(e),rr=actualResolution(e),low=hp(e),st=e.redesignBossState??{},resolved=rr!=null;
 // Options already filtered for MP/cooldown/status/target/formation limits.
 // No candidate is fabricated here. Forced but illegal actions consume only
 // ordinary legal fallbacks, never an otherwise unavailable boss skill.
 switch(id){
  case 'E007':
   if(e.redesignCharge)return singleBasic(o);
   if(r===1&&st.round!==r)return force(o,'巨牙');
   if(!e.buffs?.str){
    o=omit(o,'谷砕きの薙ぎ払い');
    if(usedAt(e,'裂牙',r))o=omit(o,'裂牙');
    if(r===1&&st.roundCount===1)return force(o,'咆哮');
    return o;
   }
   if(usedAt(e,'裂牙',r))o=omit(o,'裂牙');
   if(r>=2&&!resolved&&named(o,'谷砕きの薙ぎ払い').length)return named(o,'谷砕きの薙ぎ払い');
   return o;
  case 'E008':{
   const isolated=!b.enemies.some((x,j)=>j!==index&&living(x));
   if(isolated){o=omit(o,'重甲の構え');if(r>=2&&!resolved&&named(o,'城門の断撃').length)return named(o,'城門の断撃');}
   else {o=omit(o,'城門の断撃');if(r===1&&!st.roundCount)return force(o,'重甲の構え');}
   return rr===r?singleBasic(o):o;
  }
  case 'E011':
   if(opening(e,r,'闇弾',o))return opening(e,r,'闇弾',o);
   if(e.hp<=e.maxHp*.50)o=omit(o,'冥燭の夜');
   if(e.hp<=e.maxHp*.40&&named(o,'冥燭の夜・決戦').length)return named(o,'冥燭の夜・決戦');
   if(rr===r||e.redesignCharge?.round===r)o=omit(o,'決戦の構え');
   return named(o,'冥燭の夜').length?named(o,'冥燭の夜'):o;
  case 'E015':
   if(r===1&&st.round!==r)return singleBasic(o);
   if(r===1&&st.roundCount===1)return force(o,'薙ぎ払い斬撃');
   if(resolved&&s.postStep===0)return singleBasic(o); // keep sweep legal in same R
   if(resolved&&s.postStep===1)return force(o,'薙ぎ払い斬撃');
   if(rr===r||e.redesignCharge?.round===r)o=omit(o,'岩砕きの大拳・決戦','決戦の構え');
   if(e.hp<=e.maxHp*.40&&named(o,'岩砕きの大拳・決戦').length)return named(o,'岩砕きの大拳・決戦');
   return named(o,'岩砕きの大拳').length?named(o,'岩砕きの大拳'):o;
  case 'E025':case 'E026':
  case 'E051':case 'E056':{
   const basicName=windIds.has(id)?'潮翼の切り返し':'自律核の槍',charge=windIds.has(id)?'潮翼の暴風':'自律王の電磁砲';
   if(r===1&&st.round!==r)return force(o,basicName);
   if(!resolved||r<rr+(windIds.has(id)?2:1))o=omit(o,'薙ぎ払い打撃');
   if(resolved&&windIds.has(id)&&!s.postBasic)return force(o,basicName);
   if(r===2&&!s.prepped)return force(o,basicName);
   if(!s.prepped||r<2)o=omit(o,charge);
   if(named(o,charge).length)return named(o,charge);
   return o;
  }
  case 'E028':
  case 'E046':
   if(r===1&&st.round!==r)return basic(o);
   if(resolved&&!s.guardPerformed)return force(o,'守勢');
   o=omit(o,'守勢');
   if(id==='E046'&&(e.redesignCharge?.round===r||rr===r))o=omit(o,'薙ぎ払い打撃');
   if(id==='E028'&&(usedAt(e,'守勢',r)||e.redesignCharge?.round===r))o=omit(o,'決戦の構え');
   if(id==='E028'&&usedAt(e,'沈門剣',r))o=singleBasic(o).concat(o.filter(x=>!x.skill.basic));
   const chargeName=id==='E028'?'沈門の破砕':'灰竜の紅蓮';
   return named(o,chargeName).length?named(o,chargeName):o;
  case 'E034':
   if(r===1&&st.round!==r)return basic(o);
   if(r!==2)o=omit(o,'海王の大津波');
   if(rr!=null&&r<=rr+1)o=noWide(o);
   if(e.hp<=e.maxHp*.40&&named(o,'海王の大津波・決戦').length)return named(o,'海王の大津波・決戦');
   return named(o,'海王の大津波').length?named(o,'海王の大津波'):o;
  case 'E052':
   if(r===1&&st.round!==r)return basic(o);
   if(e.redesignCharge)return singleBasic(o);
   if(r!==2)o=omit(o,'封門の黒波');
   if(!resolved)o=omit(o,'決戦の構え');
   return named(o,'封門の黒波').length?named(o,'封門の黒波'):o;
 }
 return o;
}
// Called after the engine records actual choices. An announced charge is
// separate from a successful resolution, and aborted charges do not arm
// post-release bonuses.
export function extraARecordChoice(b,index,skill,{charge=false}={}){
 const e=b.enemies[index],id=e.redesignBossPlacement;if(!raw[id]||!skill||charge)return;
 const s=extra(e),name=skill.name;
 if(electricIds.has(id)&&name==='自律王の電磁砲') s.preparedClock=b.redesignPlayerActions??0;
 if(b.round>=2&&((electricIds.has(id)&&name==='自律核の槍')||(windIds.has(id)&&name==='潮翼の切り返し')))s.prepped=true;
 if(windIds.has(id)&&actualResolution(e)!=null&&name==='潮翼の切り返し')s.postBasic=true;
 if(id==='E015'&&actualResolution(e)!=null){
   if(s.postStep===0&&name==='岩拳')s.postStep=1;
   else if(s.postStep===1&&name==='薙ぎ払い斬撃')s.postStep=2;
 }
}
export function extraAFinishChoice(b,index,skill,{charge=false,performed=false}={}){
 const e=b.enemies[index],id=e.redesignBossPlacement;if(!raw[id]||!skill||!performed)return;
 const s=extra(e);
 if(charge){s.resolvedRound=b.round;s.postStep=0;}
 if(guardIds.has(id)&&skill.name==='守勢'){s.guardPerformed=true;s.guardRound=b.round;}
}
export function extraAChargeReady(b,index,charge){
 const e=b.enemies[index];
 if(!electricIds.has(e.redesignBossPlacement)||charge.skill.name!=='自律王の電磁砲')return true;
 return (b.redesignPlayerActions??0)>(e.redesignBossExtraA?.preparedClock??-1);
}
export function extraAEndRound(b){
 for(const e of b.enemies){
  if(e.redesignBossExtraA?.guardRound!==b.round)continue;
  if(e.buffs?.def?.[0]===.1)delete e.buffs.def;
 }
}
export function extraAReactionAllowed(e,id){
 return !(e.redesignBossPlacement==='E046'&&id==='B03'&&e.redesignBossExtraA?.guardPerformed);
}

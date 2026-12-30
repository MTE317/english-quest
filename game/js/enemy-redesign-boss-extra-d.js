// Placement-scoped support targeting and actual reaction timing. All saved
// state is JSON data; no new random values or damage multipliers are introduced.
export const extraDReleaseReady=new Set(['E122','E135','E134','E139']);
const live=e=>e?.hp>0&&!e.statuses?.petrify&&!e.fled&&!e.redesignRetired;
const monitor=(b,id)=>b.enemies.find(e=>e.redesignBossPlacement===id&&live(e));
const state=e=>e.redesignBossExtraD??={};
const sameRound=(b,e,name)=>e.redesignBossState?.records?.[name]?.round===b.round;
const omit=(o,...n)=>o.filter(x=>!n.includes(x.skill.name));
const basic=o=>o.filter(x=>x.skill.basic);
const named=(o,n)=>o.filter(x=>x.skill.name===n);
const force=(o,n)=>named(o,n).length?named(o,n):basic(o);
const actor=(b,id)=>b.enemies.findIndex(e=>e.monsterId===id&&live(e));
const friends=(b,e)=>b.enemies.filter(x=>x!==e&&live(x));
const activeCover=(b,i)=>b.enemies.some(e=>live(e)&&e.redesignCover?.target===i&&e.redesignCover?.expiresRound>=b.round&&e.redesignCover.remaining!==0);
const barrier=(b,i)=>b.enemies[i]?.buffs?.barrier?.[0]>0&&b.enemies[i]?.buffs?.barrier?.[1]>0;
// The engine's legal options must expose the full support target pool. We
// never replace a legal friend with an illegal one.
function support(o,name,target){
 const chosen=named(o,name).find(v=>(v.friends??[v.friend]).includes(target));
 return chosen?[{...chosen,friend:target}]:null;
}
const eligibleCharge=(o,n)=>named(o,n);
export function extraDObserveIsolation(b){
 for(const e of b.enemies){
  if(!['E122','E135'].includes(e.redesignBossPlacement)||!live(e))continue;
  if(!friends(b,e).length)state(e).isolatedRound??=b.round;
  else delete state(e).isolatedRound;
 }
}
export function extraDRecordReaction(b,e,id){
 // Called only when a real E07 reply consumes its effect, or the F03
 // death event dispatches. A cover setup is not a reply.
 if(e.redesignBossBattle==='E122'&&e.monsterId==='map16_golde'&&id==='E07'){
  const main=monitor(b,'E122');if(main)state(main).replyRound=b.round;
 }
 if(e.redesignBossBattle==='E135'&&((e.monsterId==='map18_vagro'&&id==='F03')||(e.monsterId==='map18_kaldi'&&id==='E07'))){
  const main=monitor(b,'E135');if(main)state(main).reactionRound=b.round;
 }
}
export function extraDAdaptAllowed(b,e){
 if(e.redesignBossPlacement!=='E135')return true;
 const s=state(e);
 return s.isolatedRound!=null&&b.round>s.isolatedRound&&s.reactionRound!==b.round&&!friends(b,e).length;
}
export function extraDResonanceAllowed(b,e){
 return !(e.redesignBossBattle==='E122'&&e.monsterId==='map16_torna');
}
export function extraDChargeReady(b,index,charge){
 const e=b.enemies[index];
 return !(e.redesignBossPlacement==='E122'&&charge.skill.name==='天地崩落'&&state(e).replyRound===b.round);
}
export function extraDChoice(b,index,o){
 const e=b.enemies[index],id=e.redesignBossPlacement;
 if(!extraDReleaseReady.has(id))return null;
 const r=b.round,first=e.redesignBossState?.round!==r,s=state(e);
 // A consumed cover reply has priority over another cover action.
 const reply=e.redesignPassives?.find(p=>p.id==='E07');
 const active=e.redesignPassiveState?.effects?.E07;
 if(reply&&active&&(active.through==null||active.through>=r)&&named(o,reply.skillName).length)return named(o,reply.skillName);
 switch(id){
  case 'E122':
   if(r===1&&first)return force(o,'地竜の牙');
   if(r<2||friends(b,e).length&&r<4)o=omit(o,'天地崩落');
   return eligibleCharge(o,'天地崩落').length?eligibleCharge(o,'天地崩落'):o;
  case 'E135':
   if(r===1&&first)return force(o,'闇の矢');
   if(r===1&&e.redesignBossState?.roundCount===1)return force(o,'城郭侯の裁き');
   if(r<2||friends(b,e).length||s.isolatedRound==null||r<=s.isolatedRound||s.reactionRound===r||sameRound(b,e,'魔城の黒霧'))o=omit(o,'暗黒の天蓋');
   if(e.redesignCharge?.round===r||sameRound(b,e,'暗黒の天蓋')||e.redesignBossState?.lastResolvedRound===r)o=omit(o,'魔城の黒霧');
   return eligibleCharge(o,'暗黒の天蓋').length?eligibleCharge(o,'暗黒の天蓋'):o;
  case 'E134':{
   const crown=actor(b,'map18_zalvan'),blade=actor(b,'map18_dolve');
   if(e.monsterId==='map18_zalvan'){
    if(blade>=0&&!barrier(b,blade)){
     const choice=support(o,'黒冠の加護',blade);if(choice)return choice;
    }
    o=omit(o,'黒冠の加護');
    return blade<0?force(o,'葬送の命令'):o;
   }
   if(e.monsterId==='map18_morgna'){
    const target=crown>=0?crown:blade;
    if(target>=0&&!activeCover(b,target)){
     const choice=support(o,'骸盾の陣',target);if(choice)return choice;
    }
    return omit(o,'骸盾の陣');
   }
   if(r===1&&first)return force(o,'墓刃');
   if(r<2)o=omit(o,'双刃の葬送');
   return eligibleCharge(o,'双刃の葬送').length?eligibleCharge(o,'双刃の葬送'):o;
  }
  case 'E139':{
   const sword=actor(b,'map19_regva'),spear=actor(b,'map19_sein'),attackers=[sword,spear].filter(i=>i>=0);
   if(e.monsterId==='map19_dolk'){
    // Cover the spear first; if only the sword lives, cover it once its
    // existing barrier expires. Never strip an existing barrier as payment.
    for(const t of [spear,sword].filter(i=>i>=0&&!barrier(b,i)&&!activeCover(b,i))){
     const choice=support(o,'金剛の守り',t);if(choice)return choice;
    }
    return omit(o,'金剛の守り');
   }
   if(e.monsterId==='map19_verdi'){
    if(attackers.length===2){
     for(const t of attackers.filter(i=>!activeCover(b,i)&&!barrier(b,i))){
      const choice=support(o,'翠旗の守勢',t);if(choice)return choice;
     }
    }
    return omit(o,'翠旗の守勢');
   }
   const main=e.monsterId==='map19_regva',burst=main?'紅蓮の大太刀':'蒼天貫き';
   if(r===1&&first)return basic(o);
   if(r<2||!main&&sword>=0&&!b.enemies[sword].redesignBossState?.records?.['紅蓮の大太刀'])o=omit(o,burst);
   return eligibleCharge(o,burst).length?eligibleCharge(o,burst):o;
  }
 }
 return o;
}

// The accepted E122 escort reply is deliberately permitted to replace the
// reserved resolution window. The charge waits; it never shares the round.
export function extraDCanReply(b,e,skill){
 const active=e.redesignPassiveState?.effects?.E07;
 return e.redesignBossBattle==='E122'&&e.monsterId==='map16_golde'&&Boolean(active)&&
    (active.through==null||active.through>=b.round)&&skill.name===e.redesignPassives?.find(p=>p.id==='E07')?.skillName;
}

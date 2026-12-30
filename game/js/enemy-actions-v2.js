// 重み付き抽選の候補・条件を計算する。乱数は既存 battle.js で一元管理する。
export function redesignAvailable(enemy,skill,round) {
  if(skill.ordinary&&(skill.oncePerRound&&enemy.ordinarySkillRounds?.[skill.id]===round))return false;
  if(skill.basic) return !(skill.magic&&enemy.statuses?.silence);
  return enemy.mp>=skill.mp&&!enemy.statuses?.fear&&!(skill.magic?enemy.statuses?.silence:enemy.statuses?.seal)
    &&(enemy.skillReadyRound?.[skill.id]??0)<=round
    &&(skill.maxUses==null||(enemy.skillUses?.[skill.id]??0)<skill.maxUses)
    &&(skill.kind!=='charge'||(enemy.redesignChargeReadyRound??0)<=round);
}
export const chargeForbidden=(enemy,skill)=>Boolean(enemy.statuses?.fear||(skill.magic?enemy.statuses?.silence:enemy.statuses?.seal));
const active=u=>u.hp>0&&!u.statuses?.petrify;
const acting=u=>active(u)&&!['sleep','freeze','stun','paralysis','confusion','charm'].some(id=>u.statuses?.[id]);
const passiveIds=u=>(u.redesignPassives??[]).map(p=>typeof p==='string'?p:p.id);
const hasGuardOrReflection=u=>u.skillProfile?.skills?.some(s=>s.kind==='cover'||s.kind==='reflect')
  ||passiveIds(u).some(id=>['E06','G02','G03','G04'].includes(id));
const isHealer=u=>u.skillProfile?.skills?.some(s=>s.kind==='heal');
const attackType=(u,type)=>u.skillProfile?.skills?.some(s=>['attack','charge'].includes(s.kind)
  &&(s.magic?'magic':'physical')===type)||(!u.skillProfile&&(type==='magic'?u.magicRate>0:u.magicRate<1));
/** Persist the chosen action, not preview/availability checks, in the enemy snapshot.
 * Call exactly once at skill spend (including charge start, excluding charge release).
 */
export function recordOrdinarySkill(enemy,skill,round) {
  if(!skill?.ordinary)return;
  if(skill.basic)enemy.ordinaryBasicCount=(enemy.ordinaryBasicCount??0)+1;
  (enemy.ordinarySkillRounds??={})[skill.id]=round;
  if(enemy.ordinaryLastActionRound!==round)enemy.ordinarySkillRoundCounts={};
  enemy.ordinaryLastActionRound=round;
  (enemy.ordinarySkillRoundCounts??={})[skill.id]=(enemy.ordinarySkillRoundCounts[skill.id]??0)+1;
  if(skill.marksRageRound)enemy.ordinaryRageRound=round;
  if(skill.kind==='cover'&&skill.coverHits)enemy.ordinaryLastCoverRound=round;
  enemy.ordinaryLastSkillId=skill.id;
}
export function advanceRedesignPhase(enemy) {
  const thresholds=enemy.skillProfile?.redesignPhaseThresholds;
  if (!thresholds?.length||enemy.hp<=0) return false;
  const hpPct=100*enemy.hp/enemy.maxHp;
  const phase=thresholds.filter(t=>hpPct<=t).length;
  if (phase<=(enemy.redesignPhase??0)) return false;
  enemy.redesignPhase=phase;
  return true;
}
export function redesignChoices(data,game,b,index,eligible,maxHp,enemyAttackValue=u=>Math.max(u.str,u.mag),enemyPhysicalAttackValue=u=>u.str) {
  const enemy=b.enemies[index], friends=b.enemies.flatMap((u,i)=>i!==index&&active(u)?[i]:[]);
  const allyRatio=i=>game.party[i].hp/maxHp(data,game.party[i]), enemyRatio=i=>b.enemies[i].hp/b.enemies[i].maxHp;
  const clock=b.redesignPlayerActions??0;
  const since=(i,id)=>(b.allies[i].redesignStatusClock?.[id]??-1)<clock;
  const phase=enemy.redesignPhase??0;
  const output=enemy.buffs?.coreOutput?.[0]??0;
  return enemy.skillProfile.skills.flatMap(base=>{
    const variant=base.phaseVariants?.[phase];
    let authored=variant ? {...base,...variant} : base;
    // A second attack still spends its slot. Only the basic may repeat, against one ally.
    if(enemy.limitSweepPerRound&&enemy.sweepUsedRound===b.round&&authored.kind==='attack'&&authored.targets>1) {
      if(!authored.basic) return [];
      authored={...authored,targets:1};
    }
    if(authored.ordinary){
      if(enemy.redesignCharge&&(!enemy.skillProfile.allowBasicWhileCharging||!authored.basic))return [];
      if(authored.alternatingBasic&&authored.basic){
        const silenced=Boolean(enemy.statuses?.silence);
        if(silenced&&authored.silenceAlternating==='pause')return [];
        if(!silenced&&(enemy.ordinaryBasicCount??0)%2===1)authored={...authored,...authored.alternatingBasic};
      }
      // Priority belongs to the current option only; never mutate the source.
      if(authored.priorityAfterSkill===enemy.ordinaryLastSkillId&&authored.priorityAfterSkill)
        authored={...authored,priority:1};
      if(authored.priorityIfAlone&&!friends.length)authored={...authored,priority:authored.priorityIfAlone};
      if(authored.partnerPower){
        const partner=friends.some(i=>b.enemies[i].monsterId===authored.partnerPower.partnerId&&acting(b.enemies[i]));
        if(partner)authored={...authored,power:authored.power*authored.partnerPower.multiplier};
      }
    }
    const fallback=authored.basic&&authored.magic&&enemy.statuses?.silence ? authored.silenceFallback : null;
    const skill=fallback ? {...authored,...fallback,id:enemy.monsterId+'_'+fallback.id,type:'physical',magic:false,
      status:undefined,statusRate:undefined,ailments:undefined} : authored;
    if(!redesignAvailable(enemy,skill,b.round))return [];
    const w=skill.when??{};
    if(output<(w.outputAtLeast??0)||output>=(w.outputBelow??Infinity)||(w.fromRound??0)>b.round||phase<(w.minPhase??0)||phase>(w.maxPhase??Infinity)||enemy.hp/enemy.maxHp*100>(w.selfHpAtMost??100)
      ||friends.length<(w.minOtherEnemies??0)||eligible.length<(w.minPlayerTargets??0))return [];
    if(skill.ordinary){
      const used=enemy.ordinarySkillRounds??{};
      if(eligible.length>(w.maxPlayerTargets??Infinity)||friends.length>(w.maxOtherEnemies??Infinity)
        ||w.excludeUsedRound?.some(id=>used[id]===b.round)||w.excludeCharging&&enemy.redesignCharge
        ||w.afterBarrierGone&&enemy.buffs?.barrier
        ||skill.kind==='cover'&&enemy.redesignCover?.target!=null&&enemy.redesignCover.remaining!==0&&b.round<=enemy.redesignCover.expiresRound
        ||w.excludeRageRound&&enemy.ordinaryRageRound===b.round
        ||w.limitAfterRage&&enemy.ordinaryRageRound===b.round&&(enemy.ordinarySkillRoundCounts?.[skill.id]??0)>0)return [];
    }
    if(['heal','cover','buff','barrier','resource','reflect'].includes(skill.kind)){
      const stat=skill.stat;
      let targets=skill.targets==='self'?[index]:friends;
      targets=targets.filter(i=>{
        const u=b.enemies[i];
        return !w.excludeEnemyIds?.includes(u.monsterId)
          &&enemyRatio(i)*100<=(w.targetHpAtMost??(skill.kind==='heal'?55:100))
          &&(!(w.unbuffedStat||w.targetNotBuffed)||!u.buffs?.[w.unbuffedStat??w.targetNotBuffed])
          &&(skill.kind!=='heal'||!Object.keys(u.statuses??{}).some(id=>data.statusEffects.get(id)?.kind==='noheal'))
          &&(skill.kind!=='cover'||!b.enemies.some(x=>x.redesignCover?.target===i&&active(x)
            &&(!x.skillProfile?.redesignOrdinary||x.redesignCover.remaining!==0)))
          &&(!skill.ordinary||(enemyRatio(i)*100<(w.targetHpBelow??Infinity)
            &&(!w.excludeGuardReflect||!hasGuardOrReflection(u))
            &&(!w.targetAttackType||attackType(u,w.targetAttackType))
            &&(!w.targetNonHealer||!isHealer(u))
            &&(!w.limitHealerCover||!isHealer(u)||!enemy.ordinaryHealerCovered)));
      });
      if(skill.selector==='highestAttack')
        targets.sort((a,c)=>enemyAttackValue(b.enemies[c])-enemyAttackValue(b.enemies[a])||a-c);
      else if(skill.selector==='highestPhysical')targets.sort((a,c)=>enemyPhysicalAttackValue(b.enemies[c])-enemyPhysicalAttackValue(b.enemies[a])||a-c);
      else targets.sort((a,c)=>enemyRatio(a)-enemyRatio(c)||a-c);
      return targets.length?[{skill,friend:targets[0],friends:targets}]:[];
    }
    let targets=eligible.filter(i=>{
      const st=b.allies[i].statuses;
      return allyRatio(i)*100<=(w.targetHpAtMost??100)&&(!w.targetLacks||!st[w.targetLacks])
        &&(!w.targetHas||st[w.targetHas])&&(!w.targetHasAny||w.targetHasAny.some(id=>st[id]))
        &&(!w.afterPlayerActionSinceStatus||since(i,w.afterPlayerActionSinceStatus))
        &&(!w.afterPlayerCommandSinceAilment||w.targetHasAny?.some(id=>st[id]&&since(i,id)))
        &&(!skill.ordinary||!w.excludeSelfHitRound||enemy.ordinaryHitsRound?.[i]!==b.round);
    });
    if(skill.selector==='lowestHpRatio')targets.sort((a,c)=>allyRatio(a)-allyRatio(c)||a-c);
    if(skill.selector==='highestHpRatio')targets.sort((a,c)=>allyRatio(c)-allyRatio(a)||a-c);
    // highestAttack は実際の戦闘ステータスで battle.js が並べ替える。
    if(!targets.length)return [];
    return [{skill,targets}];
  });
}
export function redesignCoverFor(b,target) {
  return b.enemies.findIndex((u,i)=>i!==target&&active(u)&&u.redesignCover?.target===target&&b.round<=u.redesignCover.expiresRound&&u.redesignCover.remaining!==0
    &&!['sleep','freeze','stun','paralysis','confusion','charm'].some(id=>u.statuses?.[id]));
}
export function conditionalPower(skill,ally,b,enemy) {
  const coupled=skill?.conditionalAfterStatus;
  if(coupled&&b){
    // A new application and the follow-up must be separated by a player command.
    // Ordinary conditional follow-ups that are otherwise usable stay at base power.
    const clock=b.redesignPlayerActions??0;
    const elapsed=coupled.ids.some(id=>ally.statuses?.[id]&&(ally.redesignStatusClock?.[id]??-1)<clock);
    // Passive module owns the actual E04 increase; use the recorded reaction flag.
    if(elapsed&&!(coupled.excludeVengeance&&enemy?.redesignPassiveState?.avenged?.length>0))return coupled.multiplier;
  }
  const p=skill?.conditionalPower;
  if(p&&ally.statuses?.[p.status])return p.multiplier;
  const e=skill?.effect?.powerIfHitTargetHasAny;
  return e&&e.ailments.some(id=>ally.statuses?.[id])?e.multiplier:1;
}

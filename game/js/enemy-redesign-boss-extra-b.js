// Explicit placement rules for the status-followup, preparation and protection
// group. This module operates on V2 legal candidates (after MP/status/cooldown
// and shared family restrictions) and changes only the authored named actions.
const OWN = new Set(['E063','E066','E069','E071','E074','E076','E077','E078','E080','E083','E085','E093','E098']);
export const extraBPlacements=OWN;
const living=e=>e?.hp>0&&!e.statuses?.petrify&&!e.redesignRetired&&!e.fled;
const cells=b=>b.allies??[];
const s0=e=>e.redesignBossState??{};
const x0=e=>e.redesignExtraB??{};
const x=e=>e.redesignExtraB??={};
const last=e=>s0(e).last;
const rec=(e,n)=>s0(e).records?.[n]??{};
const used=(e,n)=>rec(e,n).count??0;
const roundUsed=(e,n,r)=>rec(e,n).round===r;
const friends=(b,e)=>b.enemies.filter(u=>u!==e&&living(u));
const pick=(opts,...names)=>{for(const n of names){const c=opts.filter(o=>o.skill.name===n);if(c.length)return c;}return opts.filter(o=>o.skill.basic);};
const omit=(opts,names)=>opts.filter(o=>!names.includes(o.skill.name));
const status=(b,i,id)=>Boolean(cells(b)[i]?.statuses?.[id]);
const has=(b,id,eligible=null)=>cells(b).some((a,i)=>a.statuses?.[id]&&!a.statuses?.petrify&&(!eligible||eligible.has(i)));
const onlyWhere=(opts,name,allowed)=>opts.flatMap(o=>{
  if(o.skill.name!==name)return [o];
  const targets=(o.targets??[]).filter(allowed);
  return targets.length?[{...o,targets}]:[];
});
const firstNamed=(opts,n)=>opts.find(o=>o.skill.name===n);
const afterInput=(b,i,id)=>(cells(b)[i].redesignStatusClock?.[id]??-1)<(b.redesignPlayerActions??0);
const activeCover=(b,e)=>e.redesignCover&&e.redesignCover.remaining!==0&&e.redesignCover.expiresRound>=b.round&&living(b.enemies[e.redesignCover.target]);
const opening=(b,e,name)=>b.round===1&&!s0(e).roundCount&&!used(e,name);
function basicOnly(opts){return opts.filter(o=>o.skill.basic).map(o=>({...o,skill:{...o.skill,targets:1}}));}
export function applyExtraBProfile(e){
  if(!OWN.has(e.redesignBossPlacement)||!e.skillProfile)return false;
  if(e.redesignBossPlacement==='E078'){
    e.skillProfile.allowBasicWhileCharging=true;
    const ward=e.skillProfile.skills.find(s=>s.name==='埋葬騎兵の守り');
    if(ward&&ward.when){const {selfHpAtMost,...other}=ward.when;ward.when=other;}
  }
  // Immediate techniques no longer carry stale charge metadata.
  for(const s of e.skillProfile.skills)if(s.kind==='attack'&&['胞殻の大突進','鍵束の影','塩骸の葬列','万槍貫き'].includes(s.name)){
    delete s.release;delete s.chargeGroup;delete s.showTarget;
  }
  return true;
}
export function extraBChargeSkillAllowed(b,e,skill){
  return e.redesignBossPlacement==='E078'&&skill.name==='蹄の地響き'&&
    e.redesignCharge?.skill?.name==='葬送突撃'&&e.redesignCharge.round===b.round+1&&!roundUsed(e,skill.name,b.round);
}
export function extraBChoice(b,index,options) {
  const e=b.enemies[index],id=e?.redesignBossPlacement;
  if(!OWN.has(id))return null;
  const r=b.round,s=s0(e),a=x0(e);
  const eligible=new Set(options.flatMap(o=>o.targets??[]));
  const present=id=>has(b,id,eligible);
  switch(id){
    case 'E063':{
      if(e.redesignCharge)return basicOnly(options);
      const frozen=present('freeze');
      if(frozen){
        const candidates=onlyWhere(options,'白狼の追撃',i=>status(b,i,'freeze')&&afterInput(b,i,'freeze'));
        return pick(omit(candidates,['凍牙の吐息','氷原の猛襲']),'白狼の追撃','氷牙の噛みつき');
      }
      if((a.sawFreeze||used(e,'凍牙の吐息'))&&firstNamed(options,'氷原の猛襲'))return pick(options,'氷原の猛襲');
      if(opening(b,e,'凍牙の吐息')||!used(e,'氷原の猛襲')&&!a.sawFreeze&&r>=(rec(e,'凍牙の吐息').round??0)+1)
        return pick(omit(options,['白狼の追撃','氷原の猛襲']),'凍牙の吐息','氷牙の噛みつき');
      return pick(options,'氷牙の噛みつき');
    }
    case 'E066':{
      const frozen=present('freeze');
      if(frozen){
        const v=onlyWhere(options,'雪霊の散弾',i=>!status(b,i,'freeze'));
        const scatter=firstNamed(v,'雪霊の散弾');
        if(scatter?.targets.length>=2)return [scatter];
        return pick(v,'吹雪の氷弾');
      }
      return pick(options,'氷霊の縛鎖','吹雪の氷弾');
    }
    case 'E069':{
      const poisoned=i=>status(b,i,'poison')||status(b,i,'toxic');
      if(last(e)==='胞殻の大突進')return pick(options,'殻角突き');
      if(opening(b,e,'毒胞子'))return pick(options,'毒胞子','殻角突き');
      const v=onlyWhere(options,'胞殻の大突進',poisoned);
      if(firstNamed(v,'胞殻の大突進'))return pick(v,'胞殻の大突進');
      const any=present('poison')||present('toxic');
      if(any)return pick(v,'殻角突き');
      if((a.needPoisonFallback||(used(e,'毒胞子')&&(a.poisonFallbackRound??0)<rec(e,'毒胞子').round))&&!roundUsed(e,'角払い',r)&&firstNamed(options,'角払い'))
        return pick(options,'角払い');
      if(!roundUsed(e,'毒胞子',r)&&!roundUsed(e,'胞殻の大突進',r)&&!roundUsed(e,'角払い',r))return pick(v,'毒胞子','殻角突き');
      return pick(options,'殻角突き');
    }
    case 'E071':{
      if(e.redesignCharge)return basicOnly(options);
      if(present('confusion'))return pick(options,'残像の風','幻羽');
      if((a.sawConfusion||used(e,'夢惑いの鱗粉'))&&firstNamed(options,'夢境の大嵐'))return pick(options,'夢境の大嵐');
      if(opening(b,e,'夢惑いの鱗粉')||!a.sawConfusion&&!used(e,'夢境の大嵐'))return pick(omit(options,['夢境の大嵐','残像の風']),'夢惑いの鱗粉','幻羽');
      return pick(options,'幻羽','残像の風');
    }
    case 'E074':{
      const poisoned=i=>cells(b)[i]?.statuses?.poison?.extraBPoisonFrom===index;
      if(a.kromilBoostRound!==r){
        const base=firstNamed(options,'菌核弾');
        const matches=base?.targets?.filter(poisoned)??[];
        if(matches.length)return [{...base,skill:{...base.skill,selector:'recordedTarget'},targets:[...matches,...base.targets.filter(i=>!matches.includes(i))]}];
      }
      if(opening(b,e,'毒の奔流')||!present('poison')&&!present('toxic')&&!roundUsed(e,'毒の奔流',r))return pick(options,'毒の奔流','菌核弾');
      if(!roundUsed(e,'胞子の雨',r)&&firstNamed(options,'胞子の雨'))return pick(options,'胞子の雨');
      return pick(options,'菌核弾');
    }
    case 'E076':{
      const v=onlyWhere(options,'鍵束の影',i=>status(b,i,'blind'));
      if(firstNamed(v,'鍵束の影'))return pick(v,'鍵束の影');
      if(opening(b,e,'宿場の宵闇'))return pick(v,'宿場の宵闇','紫灯');
      if(!present('blind')&&r>(rec(e,'宿場の宵闇').round??0)&&a.blindFallbackRound===r-1)return pick(v,'宿場の宵闇','紫灯');
      return pick(v,'紫灯');
    }
    case 'E077':{
      const v=onlyWhere(options,'塩骸の葬列',i=>status(b,i,'curse'));
      if(firstNamed(v,'塩骸の葬列'))return pick(v,'塩骸の葬列');
      if(opening(b,e,'群王の呪詛'))return pick(v,'群王の呪詛','骸の矢');
      if(!present('curse')){
        if(r>(rec(e,'群王の呪詛').round??0)&&a.curseFallbackRound===r-1)return pick(v,'群王の呪詛','骸の矢');
        return pick(v,'骸の矢');
      }
      if(!roundUsed(e,'塩骸の葬列',r)&&!roundUsed(e,'霊廟の黒霧',r))return pick(v,'霊廟の黒霧','骸の矢');
      return pick(v,'骸の矢');
    }
    case 'E078':{
      if(e.redesignCharge){
        // During preparation only one specified quake, not an ordinary attack
        // and never a second move after the charge has resolved.
        return options.filter(o=>extraBChargeSkillAllowed(b,e,o.skill));
      }
      if(e.buffs?.barrier&&rec(e,'埋葬騎兵の守り').round===r-1&&firstNamed(options,'葬送突撃'))
        return pick(options,'葬送突撃');
      if(opening(b,e,'光槍'))return pick(options,'光槍');
      if(!used(e,'埋葬騎兵の守り'))return pick(options,'埋葬騎兵の守り','光槍');
      // Preserve the barrier before next round's opening. A permitted wide
      // attack spends this slot; if none is legal, the authored normal fallback
      // consumes the guard as designed.
      if(e.buffs?.barrier&&rec(e,'埋葬騎兵の守り').round===r)return pick(options,'蹄の地響き','光槍');
      return pick(omit(options,['葬送突撃']),'光槍','蹄の地響き');
    }
    case 'E080':{
      if(e.redesignCharge)return basicOnly(options);
      if(a.beakPending){
        const beak=firstNamed(options,'鋭いくちばし');
        if(beak){
          const target=a.beakTarget;
          // The recorded target may be gone by the first post-charge slot;
          // retain the legal ordinary target pool in that case.
          return [{...beak,skill:{...beak.skill,selector:beak.targets?.includes(target)?'recordedTarget':beak.skill.selector},targets:beak.targets?.includes(target)?[target,...beak.targets.filter(i=>i!==target)]:beak.targets}];
        }
        return pick(options,'羽ばたき');
      }
      if(opening(b,e,'羽ばたき'))return pick(options,'羽ばたき');
      if(r===1&&!used(e,'潮風の刃'))return pick(options,'潮風の刃','羽ばたき');
      if(firstNamed(options,'天降る白翼'))return pick(options,'天降る白翼');
      return pick(used(e,'天降る白翼')?omit(options,['鋭いくちばし']):options,'鋭いくちばし','羽ばたき','潮風の刃');
    }
    case 'E083':{
      if(e.redesignCharge||s.lastResolvedRound===r)return basicOnly(options);
      if(!used(e,'礁穿ちの突進')){
        if(a.swirlLanded&&firstNamed(options,'礁穿ちの突進'))return pick(options,'礁穿ちの突進');
        if(a.swirlAttempted&&!a.swirlLanded&&!a.spearAfterMiss)return pick(options,'水槍','槍吻');
      }
      if(opening(b,e,'槍吻'))return pick(options,'槍吻');
      return pick(omit(options,['礁穿ちの突進']),'渦潮','槍吻','水槍');
    }
    case 'E085':{
      if(last(e)==='万槍貫き')return pick(options,'王槍');
      const use=firstNamed(options,'万槍貫き');
      if(use&&rec(e,'螺旋の突き').round===r-1&&!roundUsed(e,'槍の雨',r)&&use.targets?.length>=2)return [use];
      if(opening(b,e,'王槍'))return pick(options,'王槍');
      if(!roundUsed(e,'螺旋の突き',r)&&firstNamed(options,'螺旋の突き'))return pick(options,'螺旋の突き');
      if(!roundUsed(e,'万槍貫き',r)&&!roundUsed(e,'槍の雨',r)&&firstNamed(options,'槍の雨'))return pick(options,'槍の雨');
      return pick(options,'王槍');
    }
    case 'E093':{
      const wasGroup=Boolean(e.redesignBossInitialAllies?.length);
      const others=friends(b,e);
      if(wasGroup&&others.length&&!used(e,'大鋏の護り'))return pick(options,'大鋏の護り','泡弾');
      if(!wasGroup&&!used(e,'甲殻の構え'))return pick(options,'甲殻の構え','泡弾');
      if(!activeCover(b,e)&&(used(e,'大鋏の護り')||used(e,'甲殻の構え'))&&firstNamed(options,'外殻の大波'))return pick(options,'外殻の大波');
      if(wasGroup&&!others.length&&last(e)==='泡弾')return pick(options,'大鋏打ち','泡弾');
      return pick(options,'泡弾','大鋏打ち');
    }
    case 'E098':{
      const torg=friends(b,e).find(u=>u.monsterId==='map12_torg');
      const initialTorg=e.redesignBossInitialAllies?.includes('map12_torg');
      if(torg&&!used(e,'巨像の護り')){
        const cover=firstNamed(options,'巨像の護り');
        if(cover)return [{...cover,friend:b.enemies.indexOf(torg)}];
        return pick(options,'岩層打ち','巨像の拳');
      }
      if(!initialTorg&&!used(e,'岩門の構え'))return pick(options,'岩門の構え','岩層打ち');
      const reward=e.redesignPassiveState?.effects?.E07;
      if(reward&&reward.through>=r&&firstNamed(options,'巨像の拳'))return pick(options,'巨像の拳');
      if(!activeCover(b,e)&&!e.buffs?.def&&(used(e,'巨像の護り')||used(e,'岩門の構え'))&&firstNamed(options,'風蝕の地鳴り'))return pick(options,'風蝕の地鳴り');
      // No cover for the clam or for the departed original escort.
      return pick(options,'巨像の拳','岩層打ち');
    }
  }
  return null;
}
// Actual action spend only. No state changes from candidate previews.
export function extraBRecordChoice(b,index,skill,{charge=false}={}){
  const e=b.enemies[index],id=e?.redesignBossPlacement;
  if(!OWN.has(id)||!skill)return;
  const a=x(e),r=b.round,name=skill.name;
  if(has(b,'freeze')&&id==='E063')a.sawFreeze=true;
  if(has(b,'confusion')&&id==='E071')a.sawConfusion=true;
  if(id==='E069'){
    if(has(b,'poison')||has(b,'toxic'))a.needPoisonFallback=true;
    if(name==='角払い'){a.needPoisonFallback=false;a.poisonFallbackRound=r;}
  }
  if(id==='E076'&&name==='紫灯'&&!has(b,'blind'))a.blindFallbackRound=r;
  if(id==='E077'&&name==='骸の矢'&&!has(b,'curse'))a.curseFallbackRound=r;
  if(id==='E078'&&(charge&&name==='葬送突撃'||!charge&&skill.kind==='attack'&&skill.targets===1))delete e.buffs?.barrier;
  if(id==='E080'&&a.beakPending&&!charge){a.beakPending=false;delete a.beakTarget;}
  if(id==='E083'&&!charge){
    if(name==='渦潮')a.spearAfterMiss=false;
    if(name==='水槍')a.spearAfterMiss=true;
  }
}
export function extraBFinishChoice(b,index,skill,{performed=false,charge=false}={}){
  const e=b.enemies[index],id=e?.redesignBossPlacement;
  if(!performed||!skill)return;
  if(id==='E083'&&!charge&&skill.name==='渦潮'){
    const a=x(e),s=s0(e),hit=s.hits?.[skill.name];
    // Blind/clone-defense misses may terminate before the generic hit recorder.
    // Only the current actual action's landed record is authoritative.
    a.swirlAttempted=true;a.swirlLanded=Boolean(hit?.landed&&hit.serial===s.serial);
    return;
  }
  if(id!=='E080'||!charge||skill.name!=='天降る白翼')return;
  const a=x(e),hit=s0(e).hits?.[skill.name];
  a.beakPending=true;
  if(hit?.landed)a.beakTarget=hit.target;
}
export function extraBStatusApplied(b,index,skill,target,applied){
  if(!applied?.length)return;
  const e=b.enemies[index],id=e?.redesignBossPlacement;
  if(applied.includes('poison')){
    // The poison belongs to its latest successful source. The normal status
    // application path also clears the marker for non-attack sources.
    const poison=cells(b)[target]?.statuses?.poison;
    if(poison){
      delete poison.extraBPoisonFrom;
      if(id==='E074'&&skill?.name==='毒の奔流')poison.extraBPoisonFrom=index;
    }
  }
  if(id==='E063'&&applied.includes('freeze'))x(e).sawFreeze=true;
  if(id==='E071'&&applied.includes('confusion'))x(e).sawConfusion=true;
  if(id==='E069'&&(applied.includes('poison')||applied.includes('toxic')))x(e).needPoisonFallback=true;
}
export function extraBConditionalPower(b,e,skill,targetState){
  if(e?.redesignBossPlacement!=='E074'||skill?.name!=='菌核弾'||x0(e).kromilBoostRound===b.round)return 1;
  if(targetState?.statuses?.poison?.extraBPoisonFrom!==b.enemies.indexOf(e))return 1;
  x(e).kromilBoostRound=b.round;
  return 1.20;
}

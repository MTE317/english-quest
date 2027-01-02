// Magic stone combat: root ownership, static skill guard and runtime conditions.
import { magicStoneCatalog } from './magic-stone-catalog.js';
import { magicStoneGuard } from './magic-stone-skill-guards.js';
import { expeditionMagicStoneSnapshot, validateMagicStoneLoadout, validateLegacyExpeditionMagicStoneLoadout, MAGIC_STONE_CAPACITY_RULES, retiredLureRank } from './magic-stone-state.js';
import { normalizeAttackElements, isPhysicalElement } from './combat-formula.js';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const pct=v=>v/100;
const permitted=(root,def,mode)=>magicStoneGuard(root.originSkillId,def.effectId)===mode;
const rate=(root,id,mode)=>{
  const def=root.stones.find(x=>x.effectId===id);
  return def&&permitted(root,def,mode)?def.value:0;
};

// Only the persisted departure loadout is authoritative; do not infer a loadout
// from current inventory or accept caller-supplied effect values.
export function magicStoneBattleLoadouts(game,snapshot,{groupFor}){
  if(!snapshot?.members?.some(row=>row.stones?.length))return null;
  try {
    const legacy=snapshot.capacityRules===undefined;
    if(!legacy&&snapshot.capacityRules!==MAGIC_STONE_CAPACITY_RULES)return null;
    if(!same(snapshot,expeditionMagicStoneSnapshot(game,{legacy})))return null;
    const rows=[];
    for(const row of snapshot.members){
      if(!row.stones.length)continue;
      const member=game.party.find(m=>m.id===row.memberId), group=groupFor(member);
      const stones=row.stones.filter(s=>!retiredLureRank(s.itemId));
      if(legacy)validateLegacyExpeditionMagicStoneLoadout(stones,{group});
      else validateMagicStoneLoadout(stones,{level:member.lv,group});
      rows.push({...structuredClone(row),mainGroup:group});
    }
    return rows.length?rows:null;
  }catch{return null;}
}

export function startMagicStoneRoot(b,member,actor,skill,cm,primaryTarget,{normal=false,landing=null}={}){
  const row=b.magicStoneLoadouts?.find(r=>r.memberId===member.id);
  if(!row)return null;
  if(landing&&(landing.actorId!==member.id||!same(landing.stonesSnapshot,row.stones)))return null;
  const originSkillId=normal?'NORMAL':landing?.originSkillId??skill?.id;
  if(!originSkillId)return null;
  const rootId=landing?.rootId??`${b.actionClock}:${member.id}`;
  return {rootId,actorId:member.id,actor,originSkillId,skillLv:landing?.skillLv??skill?.level??1,
    ultimate:Boolean(landing?.ultimate??skill?.isFinal),cm,mainGroup:row.mainGroup,
    stonesSnapshot:structuredClone(landing?.stonesSnapshot??row.stones),
    authoredSkillElements:[...(skill?.elements??[])],primaryTargetId:b.enemies[primaryTarget]?.magicStoneTargetId??null,
    startStatusesByTarget:Object.fromEntries(b.enemies.map(e=>[e.magicStoneTargetId,Object.keys(e.statuses??{})])),
    // Kept separate from real statuses: no extra turn denial or other status bonuses.
    recentLocks:b.enemies.filter(e=>e.hp>0&&!e.retired&&e.stoneLockUntil>=b.round).map(e=>e.magicStoneTargetId),
    intrinsicRolls:[],positiveDirectHits:[],procAttempted:false,resourceTxId:rootId,packetCount:0};
}

// Explicit call-site permission plus root ownership and static 885-skill row.
// A normal-shaped reaction, trap or proxy never qualifies by shape alone.
export function magicStoneDirectRoot(b,member,actor,skill,{primary=false,reaction=false,selectedNormal=false}={}){
  const root=b.magicStoneRoot;
  if(!primary||reaction||!root||root.actor!==actor||root.actorId!==member.id||b.voluntaryActor!==actor)return null;
  if(root.originSkillId==='NORMAL'?!selectedNormal:skill?.id!==root.originSkillId)return null;
  const rules=skill?.effect?.rules??{},tags=skill?.effect?.tags??[];
  if(rules.proxy_attack||rules.companion_attack||rules.nature_forecast||rules.horizon_release||rules.horizon_pet_strike||
    tags.some(t=>['trap','reaction','followup'].includes(t)))return null;
  const modes=new Set(['HIT','A','R','B','W','F','K','C12','C8','C50','M','MX','Q','T','T0','DP']);
  const stones=root.stonesSnapshot.map(x=>magicStoneCatalog.item(x.itemId)).filter(def=>def&&modes.has(magicStoneGuard(root.originSkillId,def.effectId)));
  return stones.length?{...root,stones}:null;
}

const weights=(elements,shares)=>shares?new Map(shares):new Map(normalizeAttackElements(elements).map((el,_,a)=>[el,1/a.length]));
const plus=(map,key,value)=>map.set(key,(map.get(key)??0)+value);
const nearZero=1e-12;

// C50 subtracts authored half BEFORE converting, even when the weapon and
// authored elements overlap. C8 converts only the fixed physical component.
export function convertMagicStoneParts(root,{elements,elementShares,basicShares,base,kind,fixedElements=[],temporary=false,legacyElement=false,bossIntrinsic=false,offhand=false,actualMixed=false}){
  const unchanged={elements,shares:elementShares,converted:false,matching:null};
  const stone=root.stones.find(s=>s.exclusive==='element');
  if(!stone||offhand)return unchanged;
  const mode=magicStoneGuard(root.originSkillId,stone.effectId), el=stone.effectId.slice(5);
  if((mode==='M'||mode==='MX'&&actualMixed)&&base==='mag'&&kind==='mag'&&elements.includes(el))
    return {...unchanged,matching:{el,rate:pct(stone.fixedMagicBonus)}};
  if(bossIntrinsic&&base==='weapon'&&elements.includes(el)&&mode==='C12')return {...unchanged,matching:{el,rate:pct(stone.fixedMagicBonus??0)}};
  if(base!=='weapon'||temporary||legacyElement||!['C12','C8','C50'].includes(mode))return unchanged;
  const source=weights(elements,basicShares??elementShares), eligible=new Map(source);
  let matching=null;
  if(mode==='C50'){
    const fixed=normalizeAttackElements(fixedElements).filter(x=>x!=='none');
    if(!fixed.length)return unchanged;
    for(const x of fixed){
      const n=(eligible.get(x)??0)-.5/fixed.length;
      if(n < -nearZero)return unchanged;
      eligible.set(x,Math.max(0,n));
    }
    if(Math.abs([...eligible.values()].reduce((a,v)=>a+v,0)-.5)>nearZero)return unchanged;
    // Keep the original share separate even when conversion merges both sources.
    if(fixed.includes(el))matching={el,rate:pct(stone.fixedMagicBonus),authoredShare:.5/fixed.length};
  }else if(mode==='C8'){
    for(const x of eligible.keys())if(!isPhysicalElement(x))eligible.set(x,0);
  }
  const fraction=pct(mode==='C8'?stone.fixedPhysical:stone.value);
  if(!Number.isFinite(fraction))return unchanged;
  let moved=0;
  for(const [id,v] of eligible){
    if(id===el||v<=0)continue;
    const delta=v*fraction;
    source.set(id,source.get(id)-delta);moved+=delta;
  }
  if(moved>nearZero)plus(source,el,moved);
  if(matching)matching.fraction=matching.authoredShare/source.get(el);
  if(moved<=nearZero)return {...unchanged,matching};
  return {elements:[...source.keys()],shares:source,converted:true,matching};
}

export function stoneComponentBonus(root,plan,{el,enemyTypes,weak,base,kind,selectedNormal,offhand,targetStableId}){
  let add=0;
  for(const def of root.stones){
    const id=def.effectId,mode=magicStoneGuard(root.originSkillId,id);
    const physical=mode==='A'&&id===`phys_${el}`&&isPhysicalElement(el);
    const race=mode==='R'&&def.exclusive==='race'&&enemyTypes.includes(def.target);
    const attack=mode==='B'&&(id==='atk_normal'&&selectedNormal||
      id==='atk_weapon_skill'&&!selectedNormal&&base==='weapon'||
      id==='atk_magic'&&!selectedNormal&&base==='mag'&&kind==='mag');
    const pursuit=mode==='Q'&&(PURSUIT[id]?.some(status=>root.startStatusesByTarget[targetStableId]?.includes(status))||
      id==='pursuit_lock'&&root.recentLocks?.includes(targetStableId));
    if(physical||race||attack||pursuit||mode==='W'&&id==='atk_weak'&&weak)add+=pct(def.value);
  }
  const common=Math.max(0,add);
  const match=plan.matching;
  if(match?.el!==el)return common;
  // Only the authored share earns the matching bonus.
  return common+match.rate*(match.fraction??1);
}
export function stoneAccuracy(root,base,kind) {
  if (!root || (base!=='weapon' && kind!=='phys')) return 0;
  return pct(rate(root,'atk_hit','HIT'));
}

export function stonePenetration(root,physical,original){
  const value=rate(root,physical?'atk_def_pierce':'atk_res_pierce','F');
  // An existing innate value above the new stone cap is preserved, not nerfed.
  return Math.max(original,Math.min(physical?.70:.90,original+pct(value)));
}
export function stoneCritical(root,critical,original){
  return critical?Math.max(original,Math.min(3,original+rate(root,'atk_crit','K'))):original;
}
export function stoneLimitedDamage(d0,d1){
  return d0>0?Math.max(0,d1):0;
}

const PURSUIT={
  pursuit_dot:['poison','toxic','burn','bleed'],
  pursuit_lock:['sleep','paralysis','freeze','stun'],
  pursuit_limit:['bind','fear','silence','seal','blind','confusion','charm'],
  pursuit_weak:['curse','weaken']
};
export function recordStoneLock(enemy,id,round) {
  if (enemy.magicStoneTargetId && enemy.hp>0 && !enemy.retired && PURSUIT.pursuit_lock.includes(id))
    enemy.stoneLockUntil=round+1;
}
export const DOT_IDS=new Set(['poison','toxic','burn','bleed']);
export function rootStoneValue(b,actor,skillId,id,modes) {
  const root=b?.magicStoneRoot;
  if (!root || root.actor!==actor || b.voluntaryActor!==actor || root.originSkillId!==skillId) return 0;
  const item=root.stonesSnapshot.map(r=>magicStoneCatalog.item(r.itemId)).find(s=>s?.effectId===id);
  return item&&modes.includes(magicStoneGuard(root.originSkillId,id))?item.value:0;
}
export function loadoutStoneValue(b,member,skill,id,modes){
  const slot=b?.magicStoneLoadouts?.find(r=>r.memberId===member.id);
  const item=slot?.stones.map(r=>magicStoneCatalog.item(r.itemId)).find(s=>s?.effectId===id);
  return item&&modes.includes(magicStoneGuard(skill.id,id))?item.value:0;
}
function pendingProc(root){
  if(!root||root.procAttempted||root.ultimate||root.cm!==1||!root.positiveDirectHits.length)return null;
  const def=root.stonesSnapshot.map(r=>magicStoneCatalog.item(r.itemId)).find(s=>s?.exclusive==='proc');
  return def&&['T','T0'].includes(magicStoneGuard(root.originSkillId,def.effectId))?def:null;
}

function procTargetId(b,root,skill){
  return skill?.effect?.tgt==='random'
    ? root.positiveDirectHits.find(hit=>b.enemies.some(e=>e.magicStoneTargetId===hit.targetStableId&&e.hp>0&&!e.retired&&!e.statuses?.petrify))?.targetStableId
    : root.primaryTargetId;
}

// Called before recording the intrinsic roll. Consume the stone on the attempt,
// including a failed roll. Conditional riders (e.g. beast fear) remain separate.
export function takeMatchingProcRate(b,actor,skill,target,id){
  const root=b.magicStoneRoot;
  if(!root||root.actor!==actor||b.voluntaryActor!==actor||root.originSkillId!==skill?.id||
    skill.effect?.st?.[0]!==id)return 0;
  const def=pendingProc(root);
  if(!def||def.target!==id||magicStoneGuard(skill.id,def.effectId)!=='T0')return 0;
  const targetId=procTargetId(b,root,skill);
  if(b.enemies[target]?.magicStoneTargetId!==targetId)return 0;
  const attempt=eligibleProc(b,root,def,targetId);
  if(!attempt)return 0;
  root.procAttempted=true;
  return attempt.rate;
}

// S may exceed one before resistances. Preserve that existing surplus.
export function combineStoneStatusRate(skillRate,stoneRate){
  return skillRate+Math.max(0,1-skillRate)*stoneRate;
}

// Root-level one-shot proc selection: never retarget a dead selected target.
export function stoneProcAttempts(b,skill){
  const root=b.magicStoneRoot;
  const def=pendingProc(root);
  if(!def)return [];
  root.procAttempted=true;
  const targetId=procTargetId(b,root,skill);
  const ids = root.sweepingNormal && !skill
    ? new Set(root.positiveDirectHits.map(hit=>hit.targetStableId)) : [targetId];
  return Array.from(ids,id=>eligibleProc(b,root,def,id)).filter(Boolean);
}

export function stoneProcAttempt(b,skill){
  return stoneProcAttempts(b,skill)[0] ?? null;
}

function eligibleProc(b,root,def,targetId){
  const target=b.enemies.findIndex(e=>e.magicStoneTargetId===targetId);
  if(target<0||!root.positiveDirectHits.some(hit=>hit.targetStableId===targetId))return null;
  const e=b.enemies[target],id=def.effectId.slice(5);
  if(e.hp<=0||e.retired||e.statuses?.petrify||e.statuses?.[id]||
    root.startStatusesByTarget[targetId]?.includes(id)||
    id==='poison'&&(e.statuses?.toxic||root.startStatusesByTarget[targetId]?.includes('toxic'))||
    root.intrinsicRolls.some(r=>r.targetStableId===targetId&&r.statusId===id))return null;
  return {target,id,rate:def.value/100};
}

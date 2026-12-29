// Equipment recommendation only: deterministic neutral-enemy approximation.
// Never simulates or modifies combat, learned skills, inventory, or quest state.
import { computeStats, equipmentAttackPreview, commonWeaponSupport, attackSpellPower } from './character.js?v=perf-step8-1';
import { effectiveSkill, jobSkills, isLearned, memberMods } from './growth.js?v=perf-step8-1';
import { equippedUltimateIds } from './ultimate-slots.js?v=ultimate-rarity-2';
import { skillEquipmentBlock } from './skill-equipment.js?v=shield-skills-1';
import { rolePriorities } from './recommendation-roles.js';
import { fixedLoadout, fixedBattleWeaponType, fixedResistance, isFixedPersonalDirect, fixedDirectDamageBonus, fixedIncomingDamageMultiplier, fixedRoundRestoration } from './fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
import { attackReference, referenceEquipment, normalizeAttackElements, defenseFactor, isPhysicalElement } from './combat-formula.js';
import { magicStoneCatalog } from './magic-stone-catalog.js';
import { magicStoneGuard } from './magic-stone-skill-guards.js';
import { convertMagicStoneParts, stoneComponentBonus, stonePenetration, stoneCritical, DOT_IDS } from './magic-stone-combat.js';
import { armorStarFactor, weaponStarFactor } from './early-encounter-balance.js';
import { attackProfile, skillMp } from './battle.js?v=perf-step8-1';
import { design, proficiency } from './f2.js';

const FORMULA = {mode:'split', equipmentElements:'C50'};
const GEAR_SLOTS=['accessory1','accessory2','arm','body','cloak','head','offhand','weapon'];
const modelKey=g=>g?g.id+':'+g.quality:'-';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const average=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
const max=xs=>Math.max(0,...xs);
const attacks=new Set(['attack','jump','delayed']);
const healing=new Set(['heal','heal_all','revive']);
const support=new Set(['party_buff','buff','self_buff','ally_buff','debuff']);
const hasShield=s=>Boolean(s.effect?.shield||s.effect?.rules?.shield||s.effect?.rules?.entry_barrier||s.effect?.rules?.arcana_barrier||s.effect?.rules?.discipline_party_barrier);
const skillIds=m=>[...new Set([...(m.loadout?.actions??[]),...(m.loadout?.passives??[]),...equippedUltimateIds(m)].filter(Boolean))];
const originals=(data,m)=>skillIds(m).map(id=>data.skills.get(id)).filter(s=>s&&isLearned(m,s));
const skillStatus=s=>Array.isArray(s?.effect?.st)?s.effect.st[0]:null;
const modes=(id,stone,...allowed)=>allowed.includes(magicStoneGuard(id,stone.effectId));
const stoneRate=(stones,id,key,allowed)=>stones.find(s=>s.effectId===key&&modes(id,s,...allowed))?.value??0;
const groupFor=wt=>magicStoneCatalog.weaponGroup(wt?.id);
const neutralStates=new Set(['poison','toxic','burn','bleed','sleep','paralysis','freeze','stun','bind','fear','silence','seal','blind','confusion','charm','curse','weaken','taunt','doom']);
const rarityOfStatus=id=>['sleep','paralysis','freeze','stun','confusion','charm','doom','taunt'].includes(id)?1.25:1;
const pursuitStatuses={pursuit_dot:['poison','toxic','burn','bleed'],pursuit_lock:['sleep','paralysis','freeze','stun'],pursuit_limit:['bind','fear','silence','seal','blind','confusion','charm'],pursuit_weak:['curse','weaken']};

function eligibleStones(instances,wt) {
  const group=groupFor(wt), effects=new Set(), exclusive=new Set(), ids=new Set();
  return (instances??[]).flatMap(i=>{
    const s=magicStoneCatalog.item(i.itemId);
    if(!s||s.group!=='all'&&s.group!==group||ids.has(i.uid)||effects.has(s.effectId)||s.exclusive&&exclusive.has(s.exclusive))return [];
    ids.add(i.uid);effects.add(s.effectId);if(s.exclusive)exclusive.add(s.exclusive);
    return [s];
  });
}

// Using generic weakness/race priors deliberately avoids consulting enemy master
// data or undiscovered affinities. Matching owned skills are more valuable than
// speculative conditional synergies.
function passiveDamage(skills,profile,skill,statuses,parts) {
  const e=skill?.effect??{},base=profile.base,kind=profile.kind;
  let amount=0;
  for(const s of skills.filter(x=>x.kind==='passive')) {
    const rules=s.effect?.rules??{},mod=s.effect?.mod??{};
    if(!skill)amount+=rules.selected_normal_damage??0; // preview already has mod.normal_damage
    if(kind==='mag')amount+=mod.magic_damage??0;
    if(mod.lowhp_dmg)amount+=mod.lowhp_dmg*.25;
    for(const c of rules.condition_damage??[]) {
      if(c.scope==='magic'&&kind!=='mag'||c.scope==='weapon'&&base!=='weapon'||c.scope==='normal'&&skill)continue;
      if(c.weapons?.length&&!c.weapons.includes(profile.wt?.id))continue;
      const fraction=c.elements?.length?parts.reduce((v,[id,share])=>v+(c.elements.includes(id)?share:0),0):1;
      const probability=c.when==='weapon_type'||!c.when?1:c.status&&statuses.has(c.status)?.5:.20;
      amount+=(c.rate??0)*fraction*probability;
    }
  }
  return clamp(amount,-.75,1);
}

function actionReference(data,member,st,preview,skill,ap) {
  const e=skill.effect??{},r=e.rules??{},base=ap.base;
  const weights=r.attack_reference??(r.nature_snapshot||r.nature_beast?{weights:{mag:1}}
    :r.hybrid_mag_rate>0?{weights:{weaponAbility:.5,mag:.5},equipment:['weapon',1]}
    :r.companion_attack?{weights:{str:1},equipment:['common',0]}
    :base==='weapon'?{weights:{weaponAbility:1},equipment:['weapon',1]}
    :{weights:{[base==='phys'?'str':base]:1}});
  const [type,share]=referenceEquipment(weights);
  if(!type||!Number.isFinite(share))return 0; // unsupported, not fabricated attack damage
  // Reference is stat/level-resolved and includes the actual fixed-equipment
  // scythe eligibility in attackSpellPower. Do not count an affix legacy bonus.
  const extra=share<=0?0:type==='weapon'?st.attack:type==='spell'?attackSpellPower(data,member,skill)
    :commonWeaponSupport(data,member,member.equip.weapon,{discipline:e.tags?.includes('qigong')?'qigong':null});
  return attackReference(weights,{...st,hp:st.hp/10,weaponAbility:preview.weaponBase-st.attack},{[type]:extra})
    +(r.companion_attack?Math.floor(st.hp*.08):0);
}

function rootPlan(stones,skill,ap,offhand=false) {
  const id=skill?.id??'NORMAL';
  const fixedElements=design(skill)?.fixed??skill?.effect?.rules?.sea_fixed??
    (skill?.effect?.element&&skill.effect.element!=='best'?[skill.effect.element,...[skill.effect.rules?.secondary_element].flat().filter(Boolean)]:[]);
  const root={originSkillId:id,stones,startStatusesByTarget:{neutral:[]}};
  const plan=convertMagicStoneParts(root,{elements:normalizeAttackElements(ap.elements),elementShares:ap.elementShares,basicShares:ap.basicShares,base:ap.base,kind:ap.kind,fixedElements,offhand});
  const parts=plan.shares?[...plan.shares]:normalizeAttackElements(plan.elements).map((el,_,a)=>[el,1/a.length]);
  return {id,root,plan,parts};
}

function oneAttack(row,stones,profile,mp) {
  const {skill,ap,raw,starFactor,passives,stats,hit,defense,offhand,personal}=row;
  const original=row.originalPlan;
  const {id,root,plan,parts}=personal&&stones.length?rootPlan(stones,skill,ap,offhand):original;
  const status=skillStatus(skill);
  const intrinsicNormal=!skill?passives.map(p=>p.effect?.rules?.normal_hit_status).filter(Boolean):[];
  const statusSet=new Set(profile.statuses);
  const procStone=personal&&!offhand&&!skill?.isFinal?stones.find(s=>s.exclusive==='proc'&&modes(id,s,'T','T0')&&s.effectId.slice(5)!==status && !intrinsicNormal.some(x=>x.id===s.effectId.slice(5))):null;
  const procStatus=procStone?.effectId.slice(5);
  if(procStatus)statusSet.add(procStatus);
  const crit=clamp(stats.crit+(skill?.effect?.crt??skill?.effect?.crit??0),0,.85);
  const critBase=clamp(row.critBase,1,3);
  const critValue=stoneCritical(root,true,critBase);
  const critFactor=1+crit*(critValue-1);
  const baselineCrit=1+crit*(critBase-1);
  let result=0,unstoned=0;
  const e=skill?.effect??{};
  const calc=(component,el,share,stone)=> {
    const physical=isPhysicalElement(el);
    const originalPierce=physical?clamp(e.defign??0,0,.9):0;
    const penetration=stone?stonePenetration(component.root,physical,originalPierce):originalPierce;
    const factor=defenseFactor(defense*(1-penetration));
    let bonus=stone?stoneComponentBonus(component.root,component.plan,{el,enemyTypes:[],weak:false,base:ap.base,kind:ap.kind,selectedNormal:!skill,offhand,targetStableId:'neutral'}):0;
    // Unknown target: race and weakness bonuses get conservative expectation,
    // not assumed guaranteed; matching pursuit counts existing equipped skills
    // or the same compatible proc stone without treating it as a second action.
    if(stone)for(const s of component.root.stones){
      if(s.exclusive==='race'&&modes(id,s,'R'))bonus+=s.value/100*.12;
      if(s.effectId==='atk_weak'&&modes(id,s,'W'))bonus+=s.value/100*.2;
      if(s.exclusive==='pursuit'&&modes(id,s,'Q'))bonus+=s.value/100*(pursuitStatuses[s.effectId]?.some(k=>statusSet.has(k))?.45:.10);
    }
    return share*factor*(1+clamp(bonus,0,.35));
  };
  for(const [el,share] of parts)result+=calc({root,plan},el,share,true);
  for(const [el,share] of original.parts)unstoned+=calc(original,el,share,false);
  // Equipment-special modifiers and passive conditional contributions each enter
  // once. The global root cap is shared with combat's one-action stone cap.
  let value=raw*starFactor*hit*(1+passiveDamage(passives,ap,skill,statusSet,parts))*
    Math.min(result*critFactor,unstoned*baselineCrit*1.5);
  // MP-free normal is the sustainable floor. MP reduction changes estimated
  // uses, never raw damage; when no MP is paid there is no reduction bonus.
  const cost=row.cost??0;
  const mpSave=cost?stoneRate(stones,id,'support_mp',['MP'])/100:0;
  const actualCost=Math.min(cost,Math.max(row.mpFloor??0,cost-row.mpBase*mpSave));
  value*=skill?.isFinal?.35:1/(1+2.5*actualCost/Math.max(1,mp));
  const statusRate=status?(skill.effect.st[1]??0):0;
  const boost=stoneRate(stones,id,'status_rate',['S'])/100;
  const passiveStatusRate=passives.reduce((sum,p)=>sum+(p.effect?.rules?.status_rate??[]).filter(x=>x.statuses?.includes(status)).reduce((a,x)=>a+(x.rate??0),0),0);
  const potency=stoneRate(stones,id,'dot_power',['D','DP'])/100;
  let utility=0;
  if(!offhand&&!skill)utility+=intrinsicNormal.reduce((sum,x)=>sum+clamp(x.rate??0,0,1)*rarityOfStatus(x.id),0);
  if(!offhand&&status)utility+=clamp(statusRate*(1+boost)+passiveStatusRate,0,1)*rarityOfStatus(status)*(DOT_IDS.has(status)?1+potency:1);
  if(procStone&&procStatus&&neutralStates.has(procStatus)&&procStatus!==status)
    utility+=procStone.value/100*rarityOfStatus(procStatus)*(DOT_IDS.has(procStatus)?1+potency:1)*.65;
  // No assumed elemental weak target; new elements are flexibility, so tiny
  // credit only when actual elemental conversion occurred and survived guards.
  if(plan.converted&&parts.some(([el,share])=>share>.01&&!original.parts.some(([old])=>old===el)))utility+=.04;
  return {value,utility,status:status??procStatus};
}

function supportValue(skill,stones,preview,st,baseline,mpProfile) {
  const e=skill.effect??{},r=e.rules??{},id=skill.id;
  const rate=(key,...modes)=>1+stoneRate(stones,id,key,modes)/100;
  const cost=Math.min(mpProfile.cost,Math.max(mpProfile.mpFloor,mpProfile.cost-mpProfile.mpBase*(rate('support_mp','MP')-1)));
  const sustain=skill.isFinal?.35:1/(1+2.5*cost/Math.max(1,st.mp));
  const h=healing.has(skill.kind)||r.heal_frac||r.ticket_heal;
  const frac=r.heal_frac??r.ticket_heal;
  const regen=r.regen;
  const healBase=(h?(frac?frac*st.hp:preview.heal*(e.m??1)):0)
    +(regen?(regen.frac?regen.frac*st.hp:preview.heal*(regen.m??0))*Math.min(2,regen.turns??1)*.6:0)
    +(r.heal_ally_after_attack?preview.heal*.25:0);
  const heal=healBase*rate('support_heal','H','HB')*(skill.kind==='heal_all'?1.5:1)*sustain;
  const shieldRate=r.arcana_barrier?.m??r.discipline_party_barrier?.m??.5;
  const shield=hasShield(skill)?preview.heal*shieldRate*rate('support_shield','J','JB')*sustain:0;
  const buffSum=Object.entries(e.buff??{}).reduce((n,[k,v])=>n+(Number.isFinite(v)?Math.abs(v):0)*(
    ['hp','mp','str','dex','mag','mnd','def','res','spd','luk'].includes(k)&&v>0&&skill.kind!=='self_buff'?rate('support_buff','G'):1),0);
  const buff=support.has(skill.kind)?baseline*.4*(buffSum+(skill.kind==='party_buff'?.3:.1))*sustain:0;
  // Status-only, dispels, prevention, guard and restoration of MP are sparse
  // authored effects. Credit the explicitly available action, not each rule key.
  const status=skillStatus(skill);
  const statusRate=status&&!attacks.has(skill.kind)?clamp((e.st?.[1]??0)*rate('status_rate','S'),0,1)*rarityOfStatus(status)*sustain:0;
  const util=(r.cure_prevention||r.prevent_status||r.cure||e.cure||r.dispel||e.dispel||r.guard||r.cover||r.taunt||r.cure_statuses||['cure','cure_all'].includes(skill.kind))?baseline*.16*sustain:0;
  return {heal,shield,buff,util,statusRate};
}

/** Factory scoped to one recommendation. Candidate is a supplied legal member
 * snapshot (or a partial equipment kit); stones are only proposed instances.
 * Candidate snapshots/stone instances are never mutated. Gear UID cache is
 * intentionally limited to this single call (no stale inventory/game cache).
 */
export function makeAutoEvaluator(data,game,member,{targetStar,forJobChange=false}={}) {
  const baseSkills=originals(data,member);
  if(forJobChange) {
    const seen=new Set();
    for(const s of jobSkills(data,member.job,member)) {
      if(s.isFinal||!['attack','jump','heal','heal_all','party_buff'].includes(s.kind))continue;
      const key=s.path+':'+s.kind;
      if(!seen.has(key)&&!baseSkills.some(x=>x.id===s.id)){seen.add(key);baseSkills.push(s);}
    }
  }
  const actions=baseSkills.filter(s=>s.kind!=='passive');
  const weights=rolePriorities(member.job,actions),[offense,restore,guard,speed,mana,control]=weights;
  const states=new Set((game.party??[]).flatMap(m=>originals(data,m).map(skillStatus)).filter(Boolean));
  const loads=new Map(), handCache=new Map();
  const star=targetStar??Math.ceil(member.lv/10);
  function inspect(m) {
    const load=fixedLoadout(data,m), stats=computeStats(data,m), preview=equipmentAttackPreview(data,m,stats);
    // Resolved skill levels and shield bonuses, weapon applicability and the
    // fixed weapon attack profile depend on the hands, not body/accessory gear.
    // Fixed equipment provides no REGEN/ENDURE affix inputs to memberMods.
    const handKey=modelKey(m.equip?.weapon)+'/'+modelKey(m.equip?.offhand);
    let hands=handCache.get(handKey);
    if(!hands){
      const wt=fixedBattleWeaponType(data,m.equip?.weapon);
      const ready=baseSkills.map(s=>effectiveSkill(data,m,s)).filter(s=>!skillEquipmentBlock(data,m,s));
      const passives=ready.filter(s=>s.kind==='passive');
      const statuses=new Set([...states,...ready.map(skillStatus).filter(Boolean)]);
      const mods=memberMods(data,m,k=>fixedResistance(load,k));
      const actionRows=new Map(ready.filter(s=>attacks.has(s.kind)).map(skill=>{
        const ap=attackProfile(data,m,{},null,skill,false,()=>1,FORMULA);
        return [skill.id,{ap,originalPlan:rootPlan([],skill,ap,false)}];
      }));
      const normalRows=[false,...(load.rows.offhand?.category==='weapon'?[true]:[])].map(offhand=>{
        const ap=attackProfile(data,m,{},null,null,offhand,()=>1,FORMULA);
        return {ap,offhand,originalPlan:rootPlan([],null,ap,offhand)};
      });
      hands={wt,ready,passives,statuses,mods,actionRows,normalRows,mpCache:new Map()};
      if(handCache.size>4096)handCache.clear();
      handCache.set(handKey,hands);
    }
    const {wt,ready,passives,statuses,mods}=hands;
    const baseline=20+6*m.lv, defense=50+4*m.lv;
    const critBase=clamp((data.balance.battle.crit_mult??1.5)+(mods.crit_dmg??0)+(mods.crit_damage??0),1,3);
    // The field MP cost can read maxMP (the low-MP passive condition). Key by
    // its exact value as well as current MP; no battle context is supplied.
    const mpKey=stats.mp+':'+m.mp;
    let mpProfiles=hands.mpCache.get(mpKey);
    if(!mpProfiles){
      mpProfiles=new Map(ready.filter(s=>s.kind!=='passive').map(s=>{
        const mpBase=s.isFinal?0:(s.mp??0)*(1+(data.balance.mp_rules?.skill_mp_per_lv??0)*(m.lv-1));
        return [s.id,{cost:s.isFinal?0:skillMp(data,m,s),mpBase,mpFloor:Math.ceil(mpBase*.50)}];
      }));
      if(hands.mpCache.size>256)hands.mpCache.clear();
      hands.mpCache.set(mpKey,mpProfiles);
    }
    const hit=clamp(.87+load.hit/100+(mods.accuracy??0),.1,1);
    const currentSpecials=load.specials;
    const directFactor=skill=>isFixedPersonalDirect(skill,{voluntary:true,selectedNormal:!skill})?
      1+fixedDirectDamageBonus(currentSpecials,stats.hp,stats.hp)*.75+fixedDirectDamageBonus(currentSpecials,stats.hp*.25,stats.hp)*.25:1;
    const normal=({ap,offhand,originalPlan})=>{
      return {skill:null,ap,originalPlan,raw:(offhand?preview.subNormal:preview.normal)*directFactor(null),
        starFactor:weaponStarFactor(star,(offhand?load.rows.offhand:load.rows.weapon)?.star??1),passives,stats,hit,defense,critBase,mpBase:0,mpFloor:0,cost:0,offhand,personal:true};
    };
    const normalRows=hands.normalRows.map(normal);
    const attackRows=[];
    for(const skill of ready.filter(s=>attacks.has(s.kind))) {
      const {ap,originalPlan}=hands.actionRows.get(skill.id), e=skill.effect??{};
      const raw=actionReference(data,m,stats,preview,skill,ap)*(e.m??1)*(e.hits??[1]).reduce((a,b)=>a+b,0)
        *(ap.base==='weapon'?proficiency(design(skill),ap.wt?.name):1)*directFactor(skill);
      const hitSkill=clamp(hit+(e.accuracy??0)+(e.rules?.accuracy??0),.1,1);
      attackRows.push({skill,ap,originalPlan,raw:raw*(e.tgt==='all'?1.35:1)*(skill.kind==='jump'?.65:1),starFactor:weaponStarFactor(star,load.rows.weapon?.star??1),
        passives,stats,hit:hitSkill,defense,critBase,...mpProfiles.get(skill.id),offhand:false,personal:isFixedPersonalDirect(skill,{voluntary:true})||skill.kind==='jump'});
    }
    const armor=armorStarFactor(star,load.rows.body?.star??1,load.rows.head?.star??1,load.rows.arm?.star??1);
    const elem=Object.values(load.element).reduce((a,v)=>a+clamp(v,-40,60),0)/11/100;
    const statusRes=Object.values(load.status).reduce((a,v)=>a+clamp(v,0,75),0)/Math.max(1,neutralStates.size)/100;
    const incoming=clamp(fixedIncomingDamageMultiplier(currentSpecials,true),.25,2);
    const pulses=Array.from({length:4},(_,i)=>fixedRoundRestoration(currentSpecials,i+1,stats.hp));
    const pulsedHp=average(pulses.map(x=>x.hp)),pulsedMp=average(pulses.map(x=>x.mp));
    const survive=currentSpecials.some(s=>s.lethal_survival_hp===1)&&!Object.hasOwn(game.run?.fixedPhoenixUsed??{},m.id);
    const durability=(stats.def+stats.res+stats.hp/5)/armor
      *(1+stats.evasion*.55+stats.statusResist*.25+elem*.65+statusRes*.45)/(.25+.75*incoming)
      +pulsedHp/3+(survive?baseline*.08:0);
    // Raw CRT/EVA/statusResist and MND are already in computeStats/preview.
    // Other explicit passive triggers add conservative availability (not twice
    // as generic always-on stats). They cannot dominate a complete role score.
    const rules=passives.map(s=>s.effect?.rules??{});
    const reaction=rules.some(r=>r.counter||r.evasion_counter||r.evade_counter||r.riposte);
    const guardAction=ready.some(s=>s.effect?.rules?.cover||s.effect?.rules?.guard||s.effect?.rules?.taunt);
    const extra=guardAction?durability*.08:0;
    const recovery=clamp((mods.lifesteal??0)+(mods.attack_heal??0)+rules.reduce((a,r)=>a+(r.normal_lifesteal??0)*.5+(r.lifesteal_bonus??0)*.1,0),0,.4);
    const passiveOffense=1+(reaction?.3*stats.evasion*(1+(mods.counter_power??0)):0);
    const fixedScore=guard*(durability+extra)+speed*stats.spd+stats.luk*.08+mana*(stats.mp+pulsedMp*4);
    return {stats,preview,wt,ready,statuses,baseline,normalRows,attackRows,fixedScore,recovery,passiveOffense,mpProfiles,scoreCache:new Map()};
  }
  return (candidate,instances=[])=>{
    const key=GEAR_SLOTS.map(slot=>modelKey(candidate.equip?.[slot])).join('|');
    let p=loads.get(key);
    if(!p){p=inspect(candidate);if(loads.size>8192)loads.clear();loads.set(key,p);}
    const stones=eligibleStones(instances,p.wt);
    // Evaluator depends on accepted item definitions and order, not the stone
    // instance UID. UID/slot legality and tie breaks remain in the solver.
    const stoneKey=stones.map(s=>s.itemId).join('|');
    if(p.scoreCache.has(stoneKey))return p.scoreCache.get(stoneKey);
    const normal=p.normalRows.map(row=>oneAttack(row,stones,p,p.stats.mp));
    const active=p.attackRows.map(row=>oneAttack(row,stones,p,p.stats.mp));
    const n=normal.reduce((a,x)=>a+x.value,0);
    const sorted=active.map(x=>x.value).sort((a,b)=>b-a);
    // One self-directed action per turn; no summing every similar attack.
    const attack=sorted.length?.4*n+.6*(sorted[0]*.8+(sorted[1]??sorted[0])*.2):n;
    const nonAttack=p.ready.filter(s=>s.kind!=='passive').map(s=>supportValue(s,stones,p.preview,p.stats,p.baseline,p.mpProfiles.get(s.id)));
    const utility=max([...active.map(x=>x.utility),...normal.map(x=>x.utility),...nonAttack.map(x=>x.statusRate)]);
    const healingValue=max(nonAttack.map(x=>x.heal));
    const shieldValue=max(nonAttack.map(x=>x.shield));
    const buffValue=max(nonAttack.map(x=>x.buff));
    const other=max(nonAttack.map(x=>x.util));
    const score=p.fixedScore+offense*attack*p.passiveOffense+guard*attack*p.recovery*.5
      +restore*healingValue+guard*shieldValue+control*(p.baseline*.5*utility+other)+buffValue*(restore+control)/2;
    if(p.scoreCache.size>256)p.scoreCache.clear();
    p.scoreCache.set(stoneKey,score);
    return score;
  };
}

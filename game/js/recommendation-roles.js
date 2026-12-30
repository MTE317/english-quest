import { typicalEvasion } from './enemy-accuracy-v6.js';
import { weaponAccuracy } from './weapon-combat-v6.js';
import { design, proficiency } from './f2.js';
import { attackReference, referenceEquipment } from './combat-formula.js';
import { armorStarFactor, weaponStarFactor } from './early-encounter-balance.js';
import { ADVENTURE_DESIGN_V4 } from './adventure-design-v4-data.js';
import { AFFIX_V4_STACK_LIMITS, memberHasAffixV4 } from './affix-design-v4.js';
// Recommendation only. These priorities never change battle stats or equipment eligibility.
// Each row gives the relative value of offense, healing, durability, speed, MP and control.
const roles = {
  fighter:  [1, .12, .34, .48, .04, .35],
  ranged:   [1, .10, .30, .62, .06, .55],
  guardian: [.55, .28, .88, .45, .06, .50],
  caster:   [1, .15, .30, .50, .14, .50],
  healer:   [.20, 1, .48, .72, .21, .25],
  support:  [.32, .45, .44, .92, .20, .45],
  control:  [.68, .15, .35, .88, .14, 1],
  hybrid:   [.76, .52, .45, .60, .12, .50],
};
export const JOB_ROLES = Object.freeze({
  warrior:'fighter', knight:'guardian', monk:'fighter', thief:'control', hunter:'ranged',
  black_mage:'caster', white_mage:'healer', bard:'support',
  paladin:'guardian', dark_knight:'fighter', berserker:'fighter', samurai:'fighter',
  gladiator:'guardian', warrior_monk:'hybrid', ascetic:'hybrid', executioner:'fighter',
  ninja:'ranged', assassin:'ranged', bounty_hunter:'ranged', dragoon:'fighter',
  gunner:'ranged', pirate:'fighter', spellblade:'fighter', elementalist:'caster',
  witch:'control', hexer:'control', necromancer:'caster', onmyoji:'control',
  shrine_maiden:'support', summoner:'hybrid', druid:'hybrid', astrologer:'support',
  beastmaster:'fighter', puppeteer:'guardian', dancer:'support', strategist:'support',
  jester:'control', gambler:'ranged', apothecary:'healer', alchemist:'control',
  machinist:'guardian', merchant:'support', cook:'support', archaeologist:'support',
  hero:'hybrid', demon_lord:'caster', sword_saint:'fighter', sage:'caster',
  saint:'healer', overlord:'fighter',
});

const attackKinds = new Set(['attack','jump','delayed']);
const dot = new Set(['poison','toxic','bleed','burn']);

// Only include skills usable with the candidate's hands. A magic attack inherited
// by a physical job (and vice versa) uses its own reference and matching effects.
export function skillProfile(skills, weaponKind, weaponName) {
  const statuses = new Set(), elements = new Set(), attacks = [];
  let song = 0, weaponBonus = 0, magicBonus = 0;
  let healing = 0, partyBuff = false, debuff = false, shield = false;
  for (const skill of skills) {
    const e = skill.effect ?? {}, r = e.rules ?? {};
    if (skill.kind==='passive') {
      song += r.instrument?.song ?? 0;
      for (const c of r.condition_damage ?? []) {
        if (c.when==='weapon_type' && c.weapons?.includes(weaponKind)) weaponBonus+=c.rate;
        if (!c.when && !c.elements?.length && c.scope==='magic') magicBonus+=c.rate;
      }
    }
    if (e.st?.[0]) statuses.add(e.st[0]);
    if (skill.kind === 'party_buff') partyBuff = true;
    if (skill.kind === 'debuff' || r.attack_after?.debuff) debuff = true;
    if (r.entry_barrier || e.shield || r.shield) shield = true;
    if (['heal','heal_all'].includes(skill.kind) && !r.heal_frac && !r.ticket_heal && !e.revive_all)
      healing = Math.max(healing, e.m ?? 1);
    if (!attackKinds.has(skill.kind)) continue;
    for (const id of [...(skill.elements ?? []), e.element, ...(r.choose_element ?? [])])
      if (id && id !== 'none') elements.add(id);
    // Match the split combat formula's stat weights, including hybrid and
    // companion skills. The recommendation does not assume an enemy weakness.
    const base=e.base ?? 'weapon', qigong=e.tags?.includes('qigong');
    const ref=r.attack_reference ?? (r.nature_snapshot || r.nature_beast ? {weights:{mag:1}}
      : r.hybrid_mag_rate>0 ? {weights:{weaponAbility:.5,mag:.5},equipment:['weapon',1]}
      : r.companion_attack ? {weights:{str:1},equipment:['common',0]}
      : base==='weapon' ? {weights:{weaponAbility:1},equipment:['weapon',1]}
      : {weights:{[base==='phys'?'str':base]:1}});
    attacks.push({base,ref,qigong,hits:(e.hits ?? [1]).reduce((sum,v)=>sum+v,0),
      power:(e.m ?? 1)*proficiency(design(skill),weaponName),scythe:r.scythe_spell,companion:r.companion_attack});
  }
  return { attacks, statuses, elements, healing, partyBuff, debuff, shield, weaponBonus, magicBonus,
    song: skills.some(s=>s.effect?.tags?.includes('song')) ? song : 0 };
}

// Raw stats, CRT/EVA and general status resistance already feed computeStats.
// Healing power and MND are already in the preview. Score each remaining effect
// on its applicable action, with reduced credit for unknown enemy conditions.
export function roleScore(data, member, st, preview, context, effects, scythePower, commonPower) {
  const {profile,weapon,element} = context;
  const role = JOB_ROLES[member.job] ?? 'fighter';
  const [offense, restore, guard, speed, mana, control] = roles[role];
  const {attacks, statuses, elements, healing, partyBuff, debuff, shield} = profile;
  const v4 = memberHasAffixV4(member);
  const rate = key => {
    const [family,target] = key.split(':');
    const cap = v4 ? (family === 'STATUS_RES' && !target
      ? AFFIX_V4_STACK_LIMITS.ALL_STATUS_RES : AFFIX_V4_STACK_LIMITS[family]) : undefined;
    return Math.min(cap ?? data.affixV2?.registry.get(key)?.cap ?? 100, effects[key] ?? 0) / 100;
  };
  const band = context.targetStar ?? Math.ceil(member.lv/10);
  const physical = 1 + rate('DEF_PIERCE')*.35 + rate('HIT')*.25
    + st.crit*(.5 + rate('CRIT_DMG'));
  const magic = 1 + rate('RES_PIERCE')*.35;
  // Evaluate fixed weapons per hand against one target. Only normals use sweep damage.
  const main = context.mainTraits;
  const handPower = traits => {
    if (!traits) return physical;
    const hit = weaponAccuracy({evasion:typicalEvasion(band)}, false, traits.hit_pp);
    const crit = st.crit + ((traits.crit_bonus_pp ?? 0) - (main.crit_bonus_pp ?? 0))/100;
    return hit * (1 + Math.min(.85, Math.max(0, crit)) * .5);
  };
  const strike = handPower(main);
  const normalBase = main
    ? preview.normal * strike * ((main.normal_all_pct ?? 100)/100) + preview.subNormal * handPower(context.subTraits)
    : (preview.normal + preview.subNormal) * (weapon?.attackStat==='mag' ? magic : physical);
  const normal = normalBase
    * (1 + rate('NORMAL_DMG') + rate('EXTRA_HIT')*.6 + rate('NORMAL_ALL')*.5);
  let best = 0;
  const stats = {...st, hp:st.hp/10, weaponAbility:preview.weaponBase-st.attack};
  for (const {base,ref,qigong,hits,power,scythe,companion} of attacks) {
    const [type,share] = referenceEquipment(ref);
    const equipment = type==='weapon' ? st.attack : type==='spell' ? preview.spell-st.mag+(scythe?scythePower:0)
      : share>0 ? commonPower(qigong) : 0;
    const value = attackReference(ref,stats,{[type]:equipment}) + (companion?Math.floor(st.hp*.08):0);
    const bonus = base==='mag' ? rate('MAGIC_DMG')+profile.magicBonus
      : base==='weapon' && !qigong ? rate('WEAPON_SKILL_DMG')+profile.weaponBonus : 0;
    best=Math.max(best,value*power*hits*(base==='mag' ? magic : base==='weapon' && !qigong ? strike : physical)*(1+bonus));
  }
  // Do not let many near-identical skills multiply the score. Keep a fallback
  // for a new job with no attacks set and little reason to spend MP yet.
  const fallback = role==='caster' ? preview.spell : normal;
  const attack = best ? .25*normal + .75*best : fallback;
  const heal = preview.heal * (healing || (role==='healer' ? 1 : 0));
  // 対象★が未指定のときは従来のLv推定・評価幅。指定時は戦闘係数を使う。
  const star = slot => context.starForGear
    ? context.starForGear(member.equip[slot]) : data.equipment.get(member.equip[slot]?.id)?.star ?? 1;
  const weaponFactor = weaponStarFactor(band,star('weapon'));
  const armorFactor = armorStarFactor(band,star('body'),star('head'),star('arm'));
  const weaponWeight = context.targetStar != null ? weaponFactor : Math.max(.12, weaponFactor);
  // 指定時は実戦の係数。指定なしは従来の探索幅を維持する。
  const armorPenalty = context.targetStar != null ? armorFactor : Math.min(3, armorFactor);
  const durability = (st.def+st.res+st.hp/5) / armorPenalty;
  let damage = rate('WEAK_DMG')*.25 + rate('FIRST_HIT')*.2 + rate('NORMAL_SKILL')*.15
    + rate('VS_DEBUFFED')*(debuff ? .55 : .15);
  let utility = 0, resistance = 0;
  for (const key of Object.keys(effects)) {
    const [family,id] = key.split(':');
    if (family==='ELEM_DMG' && (elements.has(id) || weapon?.elements?.includes(id) || element===id || effects['ELEMENT:'+id])) damage+=rate(key)*.5;
    if (family==='TYPE_BONUS') damage+=rate(key)*.12;
    if (family==='VS_STATUS') {
      // V4 targets are groups, while the equipped skill profile contains
      // individual ailments. Read the same membership as the combat engine.
      const matches = statuses.has(id) || v4 && ADVENTURE_DESIGN_V4.statusGroups[id]?.some(status=>statuses.has(status));
      damage+=rate(key)*(matches ? .55 : .1);
    }
    if (family==='STATUS_ON_HIT') utility+=rate(key)*control*.5;
    if (family==='STATUS_RATE' && (id ? statuses.has(id) : statuses.size)) utility+=rate(key)*control;
    if (family==='DOT_POWER' && (id ? statuses.has(id) && dot.has(id) : [...statuses].some(s=>dot.has(s))))
      utility+=rate(key)*control*.5;
    if (family==='TYPE_RES' || family==='ELEM_RES' || (family==='STATUS_RES' && id)) resistance+=rate(key)*.12;
  }
  const sustain = .5*(rate('PHYS_CUT')+rate('MAGIC_CUT')) + .55*st.evasion
    + .25*st.statusResist + resistance + rate('REGEN')*2 + rate('HEAL_RECEIVED')*.25
    + Math.min(1,effects.ENDURE ?? 0)*.12;
  const support = profile.song + (partyBuff ? rate('PARTY_BUFF_POWER') : 0) + (shield ? rate('SHIELD_POWER') : 0)
    + (healing ? rate('OVERHEAL_SHIELD')*.3 : 0);
  const extra = rate('LIFESTEAL')*.5 + rate('ATTACK_HEAL')*.6
    + rate('COUNTER')*.3 + rate('EVA_COUNTER')*st.evasion*.5;
  return offense*attack*(1+damage+extra)*weaponWeight + restore*heal + guard*durability*(1+sustain)
    + speed*st.spd*(1+rate('FIRST_SPD')*.4) + st.luk*.08
    + mana*st.mp*(1+rate('MP_SAVE')+rate('MP_ON_HIT')*2+rate('CRIT_MP')*st.crit*2)
    + (20+6*member.lv)*(utility + support*(role==='support' ? 1 : .5));
}

// Score authored, bounded special effects conservatively, using role priorities.
// Conditional survival and pulse effects are not treated as always-on bonuses.
export function fixedRecommendationBonus(member,st,loadout) {
  const [offense,,guard,,mana] = roles[JOB_ROLES[member.job] ?? 'fighter'];
  const baseline = 20+6*member.lv;
  return loadout.specials.reduce((sum,s)=>sum
    + offense*baseline*(s.direct_damage_add_pct??0)/100*(s.hp_lte_pct==null?1:.25)
    + guard*(st.hp/5+st.def+st.res)*(-(s.incoming_direct_damage_pct??0))/100
    + guard*st.hp/5*(s.end_round_hp_pct??0)/100
    + mana*(s.end_round_mp_flat??0)
    + guard*baseline*(s.lethal_survival_hp?0.1:0),0);
}

// Set skills, not merely job identity, determine the marginal role weights.
// Repeated similar skills are a bounded signal; ultimate-only evidence is weak.
export function rolePriorities(job,skills) {
  const weights=[...roles[JOB_ROLES[job]??'fighter']];
  const categories=new Set();
  for(const s of skills) {
    if(s.kind==='passive'||s.isFinal)continue;
    if(attackKinds.has(s.kind))categories.add('attack');
    if(['heal','heal_all','revive'].includes(s.kind)||s.effect?.rules?.heal_frac)categories.add('heal');
    if(s.effect?.rules?.shield||s.effect?.shield||s.effect?.rules?.guard||s.effect?.rules?.cover||s.effect?.rules?.taunt||s.effect?.rules?.arcana_barrier||s.effect?.rules?.discipline_party_barrier)categories.add('guard');
    if(s.effect?.st?.[0]||s.kind==='debuff')categories.add('control');
    if(s.kind==='party_buff'||s.kind==='buff')categories.add('support');
    if(s.mp>0)categories.add('mana');
  }
  if(categories.has('attack'))weights[0]=Math.max(weights[0],.7);
  if(categories.has('heal'))weights[1]=Math.max(weights[1],.8);
  if(categories.has('guard'))weights[2]=Math.max(weights[2],.7);
  if(categories.has('control'))weights[5]=Math.max(weights[5],.7);
  if(categories.has('support'))weights[3]=Math.max(weights[3],.75);
  if(categories.has('mana'))weights[4]=Math.max(weights[4],.14);
  return weights;
}

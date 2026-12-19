// Read the published browser master, not the raw legacy CSV.
// Usage: node game/verification/combat-formula/attack-catalog.mjs > /tmp/attack-catalog.csv
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { DEX_COMBAT, LEGACY_COMBAT } from '../../js/combat-rulebook.js';
import { effectiveSkill, skillMaxLevel } from '../../js/growth.js';

const data = await loadLiveData({legacySkillFixtures:true});
const elementList = (entries) => [...new Set(entries.filter(Boolean))].join('+');
const compact = object => Object.keys(object).length ? JSON.stringify(object) : '';
const quoted = value => /^[=+\-@]/u.test(String(value)) ? `"'${String(value).replaceAll('"', '""')}"`
  : `"${String(value).replaceAll('"', '""')}"`;

// Only entries whose dispatch is not described fully by the attack base in the master.
// The dispatch handlers are id-based, so do not classify these using their description text.
const nonDamage = new Map([
  ['archaeologist_A01', 'civic: inspect and mark target; no damage'],
  ['archaeologist_A05', 'civic: apply debuff; no damage'],
  ['archaeologist_A08', 'civic: transfer next-hit bonus to chosen ally; no separate hit'],
]);
const overrides = new Map();
function register(ids, path, ability, support, defense, element, candidate) {
  for (const id of ids.split(' ')) {
    assert.ok(data.skills.has(id), `missing dispatched skill ${id}`);
    assert.ok(!overrides.has(id), `duplicate dispatch ${id}`);
    overrides.set(id,{path,ability,support,defense,element,candidate});
  }
}
register('druid_A08 druid_A09', 'nature_beast', 'MAG (physical dispatch)',
  '100% spellPower', 'DEF', 'slash or blunt per ID', 'ability: MAG100% + spell100%; preserve beast condition');
register('summoner_A08 summoner_A09 summoner_U01', 'nature_contract',
  'MAG', '100% spellPower', 'RES', 'contract or chosen; A09/U01 damage only in fire mode',
  'magic; preserve charge/branch, variant power');
register('astrologer_A01 astrologer_U01', 'nature_forecast',
  'MAG snapshotted at cast', '100% spellPower snapshotted at cast', 'RES at trigger', 'light',
  'magic; preserve snapshot and forecast timer');
register('hero_A06', 'legendary', 'MAG', '100% spellPower', 'RES',
  'best of light/thunder chosen by skill', 'magic; preserve explicit selection, not generic max-element rule');
register('hero_U01', 'legendary', 'weapon weights', '100% weaponPower', 'DEF',
  'weapon + light; then best in current DEX rules', 'weapon; compare best removal separately, preserve courage');
register('demon_lord_A01 demon_lord_A04 demon_lord_A06 demon_lord_A08 demon_lord_U01', 'legendary',
  'MAG', '100% spellPower', 'RES', 'A01/U01 choose best dark/fire; A04/A06 dark; A08 fire',
  'magic; keep explicitly selected best and keep conditions');
register('hero_A01 hero_A04 hero_A08 demon_lord_A02 demon_lord_A05 demon_lord_A09',
  'legendary','weapon weights','100% weaponPower','by weapon attackStat','weapon or skill override',
  'weapon; keep resource, situational factors and after-effects');
register('sword_saint_A01 sword_saint_A02 sword_saint_A03 sword_saint_A05 sword_saint_A07 sword_saint_A09 sword_saint_U01',
  'legendary', 'weapon weights', '100% weaponPower', 'by weapon attackStat', 'slash',
  'weapon; keep chain/foe survival and existing hits');
register('sage_A01 sage_A02 sage_A03 sage_A04 sage_A08 sage_A09 sage_U01',
  'legendary_final', 'MAG', '100% spellPower', 'RES', 'selected, none, or remembered+selected',
  'magic; preserve memory/branch; split only the produced elements');
register('saint_A03','legendary_final','MAG','100% spellPower','RES','light',
  'magic baseline; separate MND trial (not presumed conversion)');
register('overlord_A01 overlord_A03 overlord_A06 overlord_A07 overlord_A09 overlord_U01',
  'legendary_final','weapon weights','100% weaponPower','by weapon attackStat',
  'A06 fire; remaining default weapon or skill effect', 'weapon; preserve haki and vulnerability');
register('alchemist_A02 alchemist_A03 alchemist_A04 alchemist_A05 alchemist_A09 alchemist_U01',
  'trio_reagents','MAG','100% spellPower','RES','selected or reagent; A03 fire+ice becomes water',
  'magic; preserve combinations, material/reagent order and optional support branch');
register('machinist_A02 machinist_A05 machinist_A06 machinist_A09 machinist_U01',
  'trio_machine','weapon weights','100% weaponPower','by weapon attackStat',
  'A02/A06/U01 blunt; A09 fire; A05 skill/weapon', 'weapon; keep fuel, mode, overdrive and bonus');
register('apothecary_A05','trio_medicine','weapon weights','100% weaponPower','by weapon attackStat','pierce',
  'weapon; preserve poison effect');
register('archaeologist_A03 archaeologist_A07 archaeologist_A09 archaeologist_U01 cook_A09',
  'civic','MAG','100% spellPower','RES','A03/A09 light; A07 earth; U01 earth+light; cook_A09 fire',
  'magic; preserve resource, guard branches and modifiers');
register('merchant_A07','civic','weapon weights','100% weaponPower','by weapon attackStat',
  'weapon or skill override','weapon; preserve taunt-dependent benefit');

function attacks(skill) {
  const { id, kind, elements, effect:e } = skill;
  const rules = e.rules ?? {};
  const paths = [];
  const base = e.base ?? 'weapon';
  const element = elementList([...(e.element ? [e.element] : elements), rules.secondary_element]);
  const magOrDef = base === 'weapon' ? 'by weapon attackStat' : base === 'mag' ? 'RES' : 'DEF';
  const add = (path, ability, support, defense, element, candidate) =>
    paths.push({path,ability,support,defense,element,candidate});
  const weapon = (path, el = element, candidate = 'weapon; preserve weapon ability weights') =>
    add(path, 'weapon weights', '100% weaponPower', 'by weapon attackStat', el || 'weapon', candidate);
  const magic = (path, el = element, scythe=false) => add(path, 'MAG',
    scythe ? '100% spellPower + 100% scytheSpellPower (eligible weapon only)' : '100% spellPower',
    'RES', el || 'none', scythe ? 'magic; preserve eligible scythe supplement without stacking again' : 'magic');
  if (nonDamage.has(id)) return [];
  if (overrides.has(id)) paths.push(overrides.get(id));
  else if (kind === 'attack') {
    if (rules.proxy_attack) add('ally_order_proxy', 'ordered ally weapon weights',
      'ordered ally 100% weaponPower', 'by ordered ally weapon attackStat', 'pierce',
      'weapon; retain ordered actor stats and attack attribution individually');
    else if (rules.hybrid_mag_rate != null) add('spellblade_hybrid',
      `weapon weights + MAG ${rules.hybrid_mag_rate * 100}% (physical weapon)`,
      '100% weaponPower', magOrDef, element || 'weapon',
      'compare current weighting with weapon weights 50% + MAG50%; weapon100%');
    else if (rules.companion_attack) add('companion_command', 'STR + floor(maxHP × 8%)', '0',
      'DEF', element, 'ability; retain HP term, STR/HP calibration needed; equipment trial separate');
    else if (base === 'def' || base === 'dex' || (rules.no_weapon_power || e.tags?.includes('qigong'))) {
      const ability = { def:'DEF',dex:'DEX' }[base] ?? 'STR';
      add('ability', ability, '0', 'DEF', element,
        `ability: ${ability}100%; ${ability === 'DEF'?'no equipment supplement':'trial of common equipment supplement 0/50/75%'}`);
    } else if (base === 'mag') magic(rules.scythe_spell ? 'scythe_spell' : rules.puppet_attack || rules.puppet_ultimate ? 'puppet_magic' : 'direct_magic', element, rules.scythe_spell);
    else if (base === 'phys') add('legacy_phys_skill', 'STR with physical traits', '80% weaponPower', 'DEF',
      element, 'audit; preserve reference until this case is measured');
    else weapon(rules.gamble ? 'gamble_weapon' : 'direct_weapon');
  } else if (kind === 'jump') weapon('jump_landing',rules.jump?.element,'weapon; preserve landing snapshot, targets, MP and answer state');
  else if (kind === 'delayed') magic('legacy_delayed');
  else if (kind === 'fixed_damage') add('legacy_fixed', 'weapon tier fixedDamageBase', '0', '0.3×RES', element,
    'compatibility path: no loaded ID currently requests this');
  if (rules.trap) {
    const ability = rules.trap.base === 'dex' ? 'DEX' : 'STR';
    add('trap', ability, '0', 'DEF', rules.trap.element,
      `ability: ${ability}100%; trial 0/50/75% common supplement; preserve trap timing/charges`);
  }
  if (rules.companion_follow) add('companion_follow', 'STR + floor(maxHP × 8%)', '0', 'DEF',
    rules.companion_follow.element, 'same ability adapter as companion command; keep separate authored hit');
  if (rules.counter) weapon('counter_stance', rules.counter.element, 'weapon; preserve eligible incoming action and shared reaction cap');
  if (rules.target_counter || id === 'gladiator_U01') weapon('counter_after_ultimate',
    rules.counter?.element, 'weapon; preserve selected target and cap');
  if (rules.kill_followup) weapon('kill_followup',rules.kill_followup.element,
    'weapon; preserve kill requirement and target selection');
  if (rules.next_magic_echo) magic('next_spell_echo', 'from triggering spell');
  if (rules.familiar || rules.after_familiar) add('familiar_followup',
    'MAG at grant', '100% spellPower + eligible scytheSpellPower at grant', 'RES at trigger',
    'none (legacy affinity hardcoded to 1)', 'magic snapshot adapter; keep mode, charges, single reaction, no crit');
  if (rules.curse_mark?.variant === 'bitter') add('bitter_mark', 'MAG at grant', '100% spellPower at grant',
    'RES at trigger', 'none (legacy affinity hardcoded to 1)',
    'magic snapshot adapter; preserve reaction clock and no crit');
  if (rules.blessing?.counter) add('blessing_counter','STR','0','DEF',rules.blessing.counter.element,
    'ability; keep no-weapon support baseline until measured');
  return paths;
}

function levelSummary(x) {
  const e=x.effect, r=e.rules ?? {};
  const n=r.nature ?? {};
  return { lv:x.level??1, mp:x.mp, ...(e.m == null ? {}:{m:e.m}), ...(e.hits ? {hits:e.hits}:{}),
    ...(r.jump ? {landing:r.jump.m}:{}), ...(r.trap ? {trap:r.trap.m}:{}),
    ...(r.counter ? {counter:r.counter.m}:{}), ...(r.target_counter ? {target_counter:r.target_counter}:{}),
    ...(r.companion_follow ? {companion_follow:r.companion_follow.m}:{}),
    ...(r.kill_followup ? {kill_followup:r.kill_followup.m}:{}),
    ...(r.next_magic_echo ? {echo:r.next_magic_echo.m}:{}),
    ...(r.familiar || r.after_familiar ? {familiar:(r.familiar ?? r.after_familiar).power}:{}),
    ...(r.curse_mark?.power != null ? {curse_mark:r.curse_mark.power}:{}),
    ...(r.blessing?.counter ? {blessing_counter:r.blessing.counter.m}:{}),
    ...(r.gamble ? {gamble:r.gamble}:{}),
    ...(Object.keys(n).length ? {nature:{power:n.power,attack:n.attack,variants:n.variants,afterForecasts:n.afterForecasts}}:{}) };
}

const columns=['job_id','job','skill_id','skill','master_kind','ultimate','max_level','route','current_stat',
  'current_equipment','current_defense','element_or_source','candidate_not_approved','level_values','dispatch_keys','note'];
const lines=[];
const compactRows = [];
function prototype(route) {
  const { path, ability } = route;
  if (path==='spellblade_hybrid') return ['武器依存50% + MAG50%','実武器100%'];
  if (path==='ability' || path==='trap') return [ability+'100%',ability==='DEF'?'なし':'共通75%（主武器の適性/気功条件あり）'];
  if (path==='blessing_counter') return ['STR100%','なし'];
  if (['companion_command','companion_follow'].includes(path)) return ['STR100% + 最大HPの専用加算','なし'];
  if (path==='legacy_fixed') return ['★の固定基礎値','なし'];
  if (path==='legacy_phys_skill') return ['STR100%','共通75%'];
  if (path==='ally_order_proxy') return ['命令先の武器依存100%','命令先の実武器100%'];
  if (ability==='weapon weights') return ['武器依存100%','実武器100%'];
  if (/MAG/.test(ability)) return [ability,route.support.includes('scythe')?'術100% + 鎌補助':'術100%'];
  return [ability,route.support];
}
const covered=new Set();
const byPath={};
for (const s of data.skills.values()) {
  const member={job:s.job,equip:{}};
  const max=skillMaxLevel(s);
  const skill=effectiveSkill(data,member,s,{level:1,generation:DEX_COMBAT});
  const legacy = effectiveSkill(data,member,s,{level:1,generation:LEGACY_COMBAT});
  const levels=Array.from({length:max},(_,i)=>({...levelSummary(effectiveSkill(data,member,s,{level:i+1,generation:DEX_COMBAT})),lv:i+1}));
  const e=skill.effect, rules=e.rules??{};
  const dispatch=Object.keys(rules).sort().join('|');
  const extra = (skill.id === 'hunter_A07' ? `old-save trap: ${legacy.effect.rules.trap.base ?? 'phys'}` : '') ||
    (rules.civic || rules.trio || rules.legendary_final || rules.legendary
      ? 'Some per-level powers/buff multipliers are chosen by callback; listed m is master, not always the used multiplier.'
      : '');
  const routes=attacks(skill);
  if (routes.length) covered.add(skill.id);
  for (const path of routes.length ? routes : [null]) {
    if(path) {
      byPath[path.path]=(byPath[path.path] ?? 0)+1;
      compactRows.push([s.id,data.jobsById.get(s.job)?.name??s.job,s.name,path.path,path.ability,path.support,
        ...prototype(path),path.element].map(quoted).join(','));
    }
    lines.push([s.job,data.jobsById.get(s.job)?.name??(s.job==='common'?'共通':''),s.id,s.name,s.kind,s.isFinal?1:0,max,
      path?.path ?? (nonDamage.has(s.id) ? 'civic_no_hit' : 'no_attack_route'),path?.ability??'',
      path?.support??'',path?.defense??'',path?.element??'',path?.candidate??'',
      path?JSON.stringify(levels):'',dispatch,nonDamage.get(s.id) ?? extra].map(quoted).join(','));
  }
}
assert(lines.length>=data.skills.size);
assert.equal([...data.skills.values()].filter(s=>s.kind==='attack' && !covered.has(s.id) && !nonDamage.has(s.id)).length,0);
if (process.argv.includes('--summary')) {
  const counts=Object.fromEntries([...Object.entries(byPath)].sort(([a],[b])=>a.localeCompare(b)));
  console.log(JSON.stringify({jobs:data.jobs.length,skills:data.skills.size,commonSkills:[...data.skills.values()].filter(s=>s.job==='common').length,withDamage:covered.size,
    nominalAttack:[...data.skills.values()].filter(s=>s.kind==='attack').length,pathRows:Object.values(counts).reduce((a,b)=>a+b,0),counts},null,2));
} else if (process.argv.includes('--attack-only')) {
  console.log('skill_id,job,skill,route,current_stat,current_equipment,trial_stat,trial_equipment,attribute_or_source');
  console.log(compactRows.join('\n'));
} else {
  console.log(columns.join(','));
  console.log(lines.join('\n'));
}

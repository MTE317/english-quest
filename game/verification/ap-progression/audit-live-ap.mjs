// node game/verification/ap-progression/audit-live-ap.mjs [output-directory]
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { skillMaxLevel, skillPrerequisite } from '../../js/growth.js';
import { fixedBattleRewards, snapshotRewardProfile } from '../../js/monster-rewards.js';
import { goldJobUnlockFee } from '../../js/temple.js';

const data = await loadLiveData();
const dir = resolve(process.argv[2] ?? 'docs/design/ap-progression');
mkdirSync(dir, {recursive:true});
function csv(name, rows) {
  assert(rows.length, name);
  const keys = Object.keys(rows[0]);
  const enc = x => '"' + String(x ?? '').replaceAll('"', '""') + '"';
  writeFileSync(resolve(dir, name + '.csv'), [keys, ...rows.map(r => keys.map(k => r[k]))].map(r => r.map(enc).join(',')).join('\n') + '\n');
}
const sum = (arr, f = x => x) => arr.reduce((n, v) => n + f(v), 0);
const skills = [...data.skills.values()];
const type = s => s.isFinal ? 'ultimate' : s.kind === 'passive' ? 'passive' : 'active';
const eligible = s => !s.effect?.optional_mastery;
const prereqs = s => s.effect?.prerequisites ?? (skillPrerequisite(data,s) ? [{id:skillPrerequisite(data,s).id,level:1}] : []);
const upgrades = s => s.effect?.levels?.map(row => row.ap) ?? [];
const direct = (s, lv = skillMaxLevel(s)) => s.apToLearn + sum(upgrades(s).slice(0, lv-1));
function dependencyCosts(items) {
  const costs = new Map();
  const seen = new Set();
  function add(s, lvl) {
    assert(s && lvl >= 1 && lvl <= skillMaxLevel(s), JSON.stringify([s?.id,lvl]));
    assert(!seen.has(s.id), 'Prerequisite cycle: ' + s.id);
    if ((costs.get(s.id) ?? 0) >= lvl) return;
    costs.set(s.id,lvl);
    seen.add(s.id);
    for (const p of prereqs(s)) add(data.skills.get(p.id),p.level);
    seen.delete(s.id);
  }
  for (const [s,lvl] of items) add(s,lvl);
  return sum([...costs], ([id,lvl]) => direct(data.skills.get(id),lvl));
}
csv('live-skills', skills.map(s => ({
  skill_id:s.id, job_id:s.job, name:s.name, type:type(s), level_limit:skillMaxLevel(s), capacity:s.cost,
  learn_ap:s.apToLearn, lv2_ap:upgrades(s)[0], lv3_ap:upgrades(s)[1], lv4_ap:upgrades(s)[2], lv5_ap:upgrades(s)[3],
  direct_max_ap:direct(s), prerequisite_ids_levels:prereqs(s).map(p => p.id+':'+p.level).join('|'),
  prerequisite_kind:s.effect?.prerequisites ? 'explicit' : prereqs(s).length ? 'previous_stage' : 'none',
  learn_with_explicit_prereqs_ap:dependencyCosts([[s,1]]), max_with_explicit_prereqs_ap:dependencyCosts([[s,skillMaxLevel(s)]]),
  counts_to_ultimate:!s.isFinal && eligible(s) && s.job !== 'common', counts_to_mastery:eligible(s) && s.job !== 'common',
})));
function minimumUltimateCost(finals, normal, required) {
  if (!finals.length || normal.length < required) return null;
  let min=Infinity;
  const chosen=[];
  function select(start) {
    if (chosen.length===required) {
      for (const final of finals) min=Math.min(min,dependencyCosts([[final,1],...chosen]));
      return;
    }
    for (let i=start;i<=normal.length-(required-chosen.length);i++) {
      chosen.push([normal[i],1]);
      select(i+1);
      chosen.pop();
    }
  }
  select(0);
  return min;
}
csv('live-jobs', data.jobs.map(j => {
  const list = skills.filter(s => s.job === j.id);
  assert(list.length > 0, j.id);
  const finals = list.filter(s => s.isFinal);
  const normal = list.filter(s => !s.isFinal && eligible(s));
  const count = data.basicJobRules.ultimate.required_skills ?? 10;
  const cheapestDirect = sum(normal.sort((a,b) => a.apToLearn-b.apToLearn).slice(0,count),s => s.apToLearn);
  const minUltimateAp=minimumUltimateCost(finals,normal,count);
  return {
    job_id:j.id, name:j.name, tier:j.tier, skills:list.length, active:list.filter(s=>type(s)==='active').length,
    passive:list.filter(s=>type(s)==='passive').length, ultimate:finals.length, published:j.skillsReady!==false,
    all_learn_direct_ap:sum(list,s=>s.apToLearn), all_max_direct_ap:sum(list,s=>direct(s)),
    mastery_ap_with_prereqs:dependencyCosts(list.filter(eligible).map(s=>[s,1])),
    ultimate_count_eligible:normal.length,
    ultimate_ap_lower_bound:finals.length && normal.length >= count ? cheapestDirect + Math.min(...finals.map(s=>s.apToLearn)) : '',
    ultimate_ap_min_with_prereqs:minUltimateAp,
    capacity_actions:data.basicJobRules.capacity.actions, capacity_passives:data.basicJobRules.capacity.passives,
    legacy_temple_level:data.jobUnlocks.get(j.id)?.temple_level,
    current_party_unlock_gold:goldJobUnlockFee(data,j.id)??0,
    current_first_switch_gold:data.balance.job_change.gold_unlock.first_fee,
  };
}));
csv('live-common-tree', data.commonTree.map(row => ({
  id:row.id, name:row.name, unlock_level:row.level, kind:row.kind, ap:row.apToLearn,
  spends_capacity:false, effect:row.effect,
})));

function apOf(node, ids, designatedBoss, bounty) {
  const members = ids.map(monsterId => ({monsterId, boss:monsterId === designatedBoss || monsterId === bounty,
    bounty:monsterId === bounty, rewardProfile:snapshotRewardProfile(data,monsterId)}));
  const result = fixedBattleRewards(data,members,node.id);
  const fallback = members.filter((_,i) => !result?.[i]);
  return { pay: sum(result??[], r=>r?.ap??0) + (fallback.length ? (
    fallback.some(e => e.boss && (!result || !e.bounty)) ? data.balance.rewards.ap_per_boss_battle : data.balance.rewards.ap_per_battle
  ) : 0), component:ids.map((_,i)=>result?.[i]?.ap??'legacy').join('|') };
}
function encounter(node,kind,label,ids,opts={}) {
  const {pay,component} = apOf(node,ids,opts.boss,opts.bounty);
  return {star:node.rank, site_id:node.id, site_name:node.name,
    encounter_type:kind, entry_id:label, enemy_ids:ids.join('|'),
    enemies:ids.length, enemy_ap:component, ap_per_eligible_member:pay,
    enemy_level_ids:ids.map(id => data.monsters.get(id)?.fixedStats?.level ?? '').join('|'),
    note:opts.note??''};
}
const encounters=[];
const expeditions=[];
for(const node of data.worldRoutes.nodes) {
  let min=0,max=0;
  for (const s of node.sections ?? []) {
    const start=encounters.length;
    for (const p of s.formation?.patterns ?? []) {
      encounters.push(encounter(node,'normal',p.id,p.enemies));
      for (const [season,v] of Object.entries(p.seasonal_variants??{})) {
        const ids = p.enemies.map((id,i)=>i===v.slot?v.to:id);
        encounters.push(encounter(node,'season-'+season,p.id,ids,{note:'seasonal substitution'}));
      }
    }
    const values=encounters.slice(start).map(r=>r.ap_per_eligible_member);
    assert(values.length, s.id);
    min+=s.battles*Math.min(...values);
    max+=s.battles*Math.max(...values);
  }
  for(const [floor,p] of Object.entries(node.fixedBattles??{})) {
    const role = data.rewardProfiles[p.boss]?.role ?? (p.label==='中ボス'?'midboss':'boss');
    const row=encounter(node,role,p.id??floor,p.enemies,{boss:p.boss});
    encounters.push(row);
    min+=row.ap_per_eligible_member;
    max+=row.ap_per_eligible_member;
  }
  for(const p of node.bounties??[]) encounters.push(encounter(node,'bounty',p.id,[p.id],{bounty:p.id,note:'target only; possible escorts add their own AP'}));
  expeditions.push({star:node.rank, site_id:node.id, name:node.name, authored_battles:node.battles, ap_min:min, ap_max:max});
}
csv('live-encounters',encounters);
csv('live-expedition-bounds',expeditions);
console.log(JSON.stringify({
  skillCount:skills.length, jobs:data.jobs.length, worlds:data.worldRoutes.nodes.length, encounterRows:encounters.length,
  skillTypes:Object.fromEntries(['active','passive','ultimate'].map(t=>[t,skills.filter(s=>type(s)===t).length])),
  commonSkillIds:skills.filter(s=>s.job==='common').map(s=>s.id),
  prereqs:skills.filter(s=>prereqs(s).length).length,
  fallbackPrereqs:skills.filter(s=>!s.effect?.prerequisites && prereqs(s).length).length,
  costBands:[...new Set(skills.map(s=>s.apToLearn))].sort((a,b)=>a-b),
  levelBands:[...new Set(skills.map(s=>skillMaxLevel(s)))].sort((a,b)=>a-b),
  liveTreeAp:sum(data.commonTree.filter(r=>r.kind!=='retired'),r=>r.apToLearn),
  directAllLearnAp:sum(skills,s=>s.apToLearn), directAllMaxAp:sum(skills,s=>direct(s)),
  rewardsByStar:Object.fromEntries([...new Set(encounters.map(r=>r.star))].map(star=>[
    star,Object.fromEntries(['normal','midboss','boss','bounty'].map(label=>{
      const ap=encounters.filter(r=>r.star===star && r.encounter_type===label).map(r=>r.ap_per_eligible_member);
      return [label,ap.length ? [Math.min(...ap), Math.max(...ap)] : null];
    }))
  ]))
},null,2));

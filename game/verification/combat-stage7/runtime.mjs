import { RETIRED_AFTERGLOW_SKILL, retireManaAfterglow } from '../../js/mana-afterglow-retirement.js';
// Offline verification bridge. No production imports of this file; no save IO.
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../js/csv.js';
import { maxHp, maxMp } from '../../js/character.js';
import { equipmentWeight, WEIGHT_C } from '../../js/equipment-weight.js';
import { capacity, effectiveSkill, equipSkill, learnBlock, learnSkill, upgradeSkill, learnedSkillLevel } from '../../js/growth.js';
import { actionOptions, createBattle, resolvePending, setPending } from '../../js/battle.js';

export const STAGE7_PUBLIC_ENABLED = false;
export const STAGE7_GENERATION = 'stage7-verification-v1';
const read = path => {
  const result = parseCsv(readFileSync(new URL('../../../docs/design/' + path, import.meta.url), 'utf8'));
  if (result.errors.length) throw new Error(`Invalid CSV: ${path}`);
  return result.rows;
};
const idPattern = /^V2-/;
const safeMapping = new Set(['same_id_name', 'unique_same_job_name']);
const activeRows = () => read('active-v3-performance-20261212/active-v3-proposal.csv');
const passiveRows = () => read('job-growth-capacity-ultimate-20261212/passive-v3-proposal.csv');
const jobRows = () => read('job-growth-capacity-ultimate-20261212/job-growth.csv');
const apRows = () => read('ap-progression/skill-ap-ledger.csv');
const stats = ['hp','mp','str','dex','mag','mnd','def','res','spd','luk'];
// Validated direct engine-path examples from #510; other V3 effect texts
// remain audit inputs, never executable authoring.
const numericSkillIds = new Set(['warrior_A01','hunter_A01','hunter_A05','black_mage_A01','white_mage_A01']);
const defaultPolicy = Object.freeze({actions:15, passives:15, ultimateSlots:3, ex:100, investment:80, minSkills:3});

// Audit fixtures read original versioned CSVs; the combined manifest can
// override growth/AP/capacity through the same adapter. Aliases are explicit.
export function readReferenceSources() {
  return {
    jobs: Object.fromEntries(jobRows().map(row => [row.job_id,{
      grades: Object.fromEntries(stats.map(stat => [stat,row[`proposal_${stat}`]])), weightCap:Number(row.weight_cap)
    }])),
    skills: apRows(),
    active: activeRows(),
    passive: passiveRows(),
  };
}

/** Normalize PR① manifest alongside the provenance-preserving CSV reader. */
export function adaptCombinedMaster(master) {
  if (master.schemaVersion!==1||master.publicEnabled!==false||!Array.isArray(master.skills))
    throw new Error('Only version 1, public-OFF verification masters can be used');
  return {
    jobs:master.jobs,mpGrowth:master.rules.mpGrowth,
    active:master.skills.filter(row=>row.kind==='active').map(row=>({
      design_id:row.designId,v3_cost_candidate:row.capacity,base_mp_candidate:row.baseMp,
      ...Object.fromEntries(row.levels.map(l=>[`v3_multiplier_lv${l.level}`,l.multiplier]))
    })),
    passive:master.skills.filter(row=>row.kind==='passive').map(row=>({
      design_id:row.designId,v3_cost_candidate:row.capacity
    })),
    skills:master.skills.map(row=>({
      design_id:row.designId, current_id:row.legacyEvidence.runtimeId, mapping:row.legacyEvidence.mapping,
      name:row.name, job_id:row.jobId, max_lv:row.levelMax, capacity:row.capacity ?? 0,
      learn_B:row.ap.learn, ultimate_eligible:row.ap.countsForUltimate?'1':'0',
      prereq_proposed:JSON.stringify(row.ap.prerequisites),
      ...Object.fromEntries(row.levels.filter(l=>l.level>1).map(l=>[`up${l.level}_B`,l.ap]))
    }))
  };
}

function isolateGrowth(base, sources, policy) {
  const mp=sources.mpGrowth??{base:12,gradeFlat:6,levelSlopeBase:1.2,levelSlopePerGrade:.3};
  const coefficients=[mp.base,mp.gradeFlat,mp.levelSlopeBase,mp.levelSlopePerGrade];
  if(coefficients.some(x=>!Number.isFinite(x)||x<0))
    throw new Error('Invalid Stage 7 MP growth coefficients');
  const [flat,grade,level,slope]=coefficients;
  const data={...base, balance:{...base.balance,
    player:{...base.balance.player, mp:`${flat} + ${grade}*gMP + (${level} + ${slope}*gMP)*(Lv-1)`},
    equipment_weight:{...base.balance.equipment_weight, enabled:false,
      caps:Object.fromEntries(Object.entries(sources.jobs).map(([id, row]) => [id,row.weightCap])),}},
    combatRulebook:{...base.combatRulebook, jobGrades:new Map(base.combatRulebook.jobGrades),
      healing:{...base.combatRulebook.healing,jobGrades:new Map(base.combatRulebook.healing.jobGrades)}},
    basicJobRules:{...base.basicJobRules, capacity:{actions:policy.actions,passives:policy.passives},
      ultimate:{...base.basicJobRules?.ultimate, required_skills:0, gauge_max:policy.ex, once_per_battle:false}},
    // Preserve all IDs in the record; remove only the capacity benefit. MP
    // regeneration is a deliberate comparison because it alters sustain.
    commonTree:(base.commonTree ?? []).map(node => node.kind==='capacity'
      || /(?:^|[;|,])\s*cap_(?:action|passive)\s*:/i.test(node.effect ?? '') ? {...node,kind:'retired'} : node),
    skills:new Map(base.skills),
    skillRulebook:new Map(base.skillRulebook),
  };
  for(const job of base.jobs) {
    const row=sources.jobs[job.id];
    if(!row || !stats.every(stat=>/^[A-D]$/.test(row.grades[stat])) || !Number.isInteger(row.weightCap))
      throw new Error(`Invalid Stage 7 job: ${job.id}`);
    data.combatRulebook.jobGrades.set(job.id,row.grades);
    data.combatRulebook.healing.jobGrades.set(job.id,row.grades.mnd);
  }
  return data;
}

export function createStage7(base, sourceGame, { verification = false, run = null, sources } = {}) {
  // Never enable for an existing live expedition midway, even if manually requested.
  if (!verification || (run && run.stage7Generation !== STAGE7_GENERATION))
    return {generation:0,data:base,game:structuredClone(sourceGame),policy:null,skills:new Map(),unresolved:[]};
  sources ??= readReferenceSources();
  const policy = sources.schemaVersion!=null ? {
    actions:sources.rules.capacity.active,passives:sources.rules.capacity.passive,
    ultimateSlots:sources.rules.capacity.ultimates,ex:sources.rules.ultimate.costEx,
    investment:sources.rules.ap.ultimateGateCandidate.sameJobInvestment,
    minSkills:sources.rules.ap.ultimateGateCandidate.minimumSkills,
  }:defaultPolicy;
  if (Object.values(policy).some(x=>!Number.isSafeInteger(x)||x<1))
    throw new Error('Invalid Stage 7 progression policy');
  if (sources.schemaVersion!=null) sources=adaptCombinedMaster(sources);

  const data=isolateGrowth(base,sources,policy);
  const game=structuredClone(sourceGame);
  const v3=new Map([...(sources.active ?? []),...(sources.passive ?? [])].map(row=>[row.design_id,row]));
  const proposed=sources.skills.filter(row=>row.design_id!=='V2-common-P01');
  const safe=proposed.filter(row=>{
    const s=base.skills.get(row.current_id);
    return s && s.job===row.job_id && s.name===row.name && safeMapping.has(row.mapping);
  });
  const byDesign=new Map(safe.map(row=>[row.design_id,row.current_id]));
  const skills=new Map(), unresolved=[];
  for (const row of proposed) {
    const id=byDesign.get(row.design_id);
    if (!id) {unresolved.push({designId:row.design_id,reason:'no verified live ID'});continue;}
    const original=base.skills.get(id);
    const req=JSON.parse(row.prereq_proposed || '[]').map(x=>({id:idPattern.test(x.id)?byDesign.get(x.id):x.id,level:x.level}));
    if (req.some(x=>!x.id || !base.skills.has(x.id))) {unresolved.push({designId:row.design_id,reason:'unmapped prerequisite'});continue;}
    const cost=original.isFinal?0:Number(v3.get(row.design_id)?.v3_cost_candidate ?? row.capacity);
    const ap=Number(row.learn_B);
    const proposedMax=Number(row.max_lv);
    if (!Number.isInteger(cost)||cost<0||!Number.isInteger(ap)||ap<1||!Number.isInteger(proposedMax)||proposedMax<1)
      throw new Error(`Invalid Stage 7 candidate: ${row.design_id}`);
    // Do not fabricate level payloads for appended ranks. Keep already-earned
    // ranks readable, but cap optional new purchases at the verified overlap.
    const levels=(original.effect.levels ?? []).map((level,index)=>({...level,ap:Number(row[`up${index+2}_B`]) || level.ap}));
    const supportedMax=Math.min(proposedMax,levels.length+1);
    const effect={...original.effect, levels, prerequisites:req, ...(original.isFinal&&{retuned:true})};
    data.skills.set(id,{...original, cost,apToLearn:ap,mp:original.isFinal?0:original.mp,effect});
    if(numericSkillIds.has(id)) {
      const candidate=v3.get(row.design_id),mp=Number(candidate?.base_mp_candidate);
      const rates=Array.from({length:supportedMax},(_,i)=>Number(candidate?.[`v3_multiplier_lv${i+1}`]));
      if(!(mp>=0&&rates.every(m=>Number.isFinite(m)&&m>0))) throw new Error(`Invalid numeric bridge ${id}`);
      const previous=data.skillRulebook.get(id)??{};
      const extra=previous.additional??{};
      data.skillRulebook.set(id,{...previous,additional:{...extra,base_mp:mp,mp_by_level:rates.map(()=>mp),
        effects_by_level:rates.map((m,i)=>({...extra.effects_by_level?.[i],m}))}});
    }
    skills.set(id,{id,designId:row.design_id,ultimateEligible:row.ultimate_eligible==='1',supportedMax,proposedMax});
    if (supportedMax<proposedMax) unresolved.push({designId:row.design_id,reason:'missing rank effect implementation'});
  }
  for(const member of game.party) {
    member.equipmentWeightGeneration=WEIGHT_C;
    member.stage7={...member.stage7,
      paid:{...member.stage7?.paid},
      ultimates:[...new Set(member.stage7?.ultimates ?? [member.loadout?.ultimate].filter(Boolean))].slice(0,policy.ultimateSlots)};
    retireManaAfterglow(data,member);
    // Only this isolated runtime wrote stage7.paid. Its recorded purchase can
    // be returned without guessing historical public costs or free grants.
    const paid=member.stage7.paid[RETIRED_AFTERGLOW_SKILL];
    if (Number.isSafeInteger(paid) && paid>0
      && Number.isFinite(member.ap) && member.ap>=0 && !data.skills.has(RETIRED_AFTERGLOW_SKILL)
      && !member.stage7.manaAfterglowRefund) {
      member.ap+=paid;
      member.stage7.manaAfterglowRefund={id:RETIRED_AFTERGLOW_SKILL,ap:paid};
      delete member.stage7.paid[RETIRED_AFTERGLOW_SKILL];
    }
    member.hp=Math.min(member.hp,maxHp(data,member)); member.mp=Math.min(member.mp,maxMp(data,member));
  }
  return {generation:STAGE7_GENERATION,data,game,policy,skills,unresolved};
}
function assertStage7(session) {
  if(session.generation!==STAGE7_GENERATION) throw new Error('Stage 7 verification is disabled');
}
export function ultimateGate(session,member,job) {
  const eligible=[...session.skills.values()].filter(r=>r.ultimateEligible &&
    session.data.skills.get(r.id).job===job && learnedSkillLevel(member,session.data.skills.get(r.id)));
  const invested=eligible.reduce((total,r)=>total+(member.stage7.paid[r.id]??0),0);
  const types=new Set(eligible.map(r=>session.data.skills.get(r.id).kind==='passive'?'passive':'active'));
  const available=[...session.skills.values()].filter(r=>r.ultimateEligible&&session.data.skills.get(r.id).job===job);
  const canMix=available.some(r=>session.data.skills.get(r.id).kind==='passive') &&
    available.some(r=>session.data.skills.get(r.id).kind!=='passive');
  return {invested,count:eligible.length,ok:invested>=session.policy.investment&&
    eligible.length>=session.policy.minSkills&&(!canMix||types.size===2)};
}
export function purchaseStage7(session, member, id, { upgrade = false } = {}) {
  assertStage7(session);
  const {data}=session, skill=data.skills.get(id), row=session.skills.get(id);
  if (!row) throw new Error('Stage 7 skill has no verified live mapping');
  if (upgrade) {
    const before=learnedSkillLevel(member,skill);
    if(before>=row.supportedMax) throw new Error('No verified next level');
    const cost=skill.effect.levels[before-1]?.ap;
    upgradeSkill(data,member,id);
    member.stage7.paid[id]=(member.stage7.paid[id]??0)+cost;
    return cost;
  }
  const blocked=learnBlock(data,member,skill);
  if (blocked) throw new Error(blocked);
  if (skill.isFinal&&!ultimateGate(session,member,skill.job).ok) throw new Error('Stage 7 ultimate investment gate');
  learnSkill(data,member,id);
  if(!skill.isFinal) member.stage7.paid[id]=(member.stage7.paid[id]??0)+skill.apToLearn;
  return skill.apToLearn;
}
export function equipStage7(session,member,id) {
  assertStage7(session);
  const {data,policy}=session, skill=data.skills.get(id);
  if(!session.skills.has(id)) throw new Error('Stage 7 skill has no verified live mapping');
  if(!skill.isFinal) return equipSkill(data,member,id);
  if(!learnedSkillLevel(member,skill)) throw new Error('Ultimate is not learned');
  const selected=member.stage7.ultimates;
  if(selected.includes(id)) throw new Error('Ultimate already equipped');
  if(selected.length>=policy.ultimateSlots) throw new Error('All ultimate slots are full');
  selected.push(id);
  member.loadout ??= {actions:[],passives:[],ultimate:null};
  member.loadout.ultimate=selected[0];
}
export function startStage7Battle(session, options, {enemySplit=false, equipmentElementGroup=false}={}) {
  const {data,game}=session;
  if(session.generation!==STAGE7_GENERATION) return createBattle(data,game,options);
  if(typeof enemySplit!=='boolean'||typeof equipmentElementGroup!=='boolean')
    throw new TypeError('Battle comparison options must be explicit booleans');
  for(const member of game.party) {
    const weight=equipmentWeight(data,member);
    if(!weight?.ok) throw new Error(`${member.name}: ${weight?.reason ?? 'invalid weight'}`);
  }
  const b=createBattle(data,game,options);
  b.combatFormula={mode:'split',equipmentElements:'C50',enemySplit,
    ...(equipmentElementGroup?{outgoingElementGroup:'equipment-v1'}:{})};
  b.stage7Generation=STAGE7_GENERATION;
  return b;
}
export function stage7Options(session,battle,actor) {
  const {data,game}=session;
  const normal=actionOptions(data,game,battle,actor);
  if (session.generation!==STAGE7_GENERATION || battle.stage7Generation!==STAGE7_GENERATION) return normal;
  const member=game.party[actor],saved=member.loadout?.ultimate;
  const opts=[];
  try {
    for (const id of member.stage7.ultimates) {
      const s=data.skills.get(id);
      if (!s?.isFinal || !learnedSkillLevel(member,s)) continue;
      member.loadout ??= {actions:[],passives:[],ultimate:null};
      member.loadout.ultimate=id;
      const option=actionOptions(data,game,battle,actor).ultimate;
      if(option) opts.push(option);
    }
  } finally {
    if(member.loadout) member.loadout.ultimate=saved??null;
  }
  return {...normal,ultimates:opts};
}
export function stage7Resolve(session,battle,action,question,correct) {
  const {data,game}=session;
  if(session.generation===STAGE7_GENERATION && battle.stage7Generation===STAGE7_GENERATION && action.type==='skill') {
    if(battle.turn?.side!=='ally'||battle.pending||battle.result) throw new Error('No current eligible ally action');
    const options=stage7Options(session,battle,battle.turn.i);
    const option=[...options.skills,...options.ultimates].find(o=>o.skill.id===action.skillId);
    if(!option||option.reason) throw new Error(option?.reason||'Skill is not equipped');
  }
  setPending(battle,action,question);
  return resolvePending(data,game,battle,correct);
}
export { capacity, effectiveSkill };

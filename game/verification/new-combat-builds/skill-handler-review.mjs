import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseCsv } from '../../js/csv.js';

const docs=new URL('../../../docs/design/',import.meta.url);
const read=path=>readFileSync(new URL(path,docs),'utf8');
const load=path=>{const csv=parseCsv(read(path));assert.deepEqual(csv.errors,[],path);return csv.rows;};
const stableKey=id=>id.startsWith('V2-')?id:'V2-'+id;
const ordinalCoverage=new Set(['id_renamed_unconfirmed','no_match']);

// Reuse candidates are execution families, not proof existing IDs are aliases.
const families={
  grouped:{route:'job-combat.scopeMatches / masterDamageBonus; component damage groups',baseline:'fixture with current skill/gear, same enemy, seed and action',checks:'Targeted category/weapon, neutral negative case, cap and coexistence; elemental/conditional rates are not universal.'},
  condition:{route:'masterCondition and action-start snapshots',baseline:'same cast with only the turn/HP/status predicate toggled',checks:'Do not let the current hit satisfy its own previous-state condition; baseline action must remain legal.'},
  reaction:{route:'existing follow-up/counter flows; add shared action ledger',baseline:'one qualifying and one nonqualifying action from the same actor',checks:'One proc at the required timing; no recursive follow-up; multi-hit/dual-wield cannot multiply action-scoped proc.'},
  status:{route:'enemyStatusChance and applyAttackStatuses; source-aware status routing',baseline:'same hit, status immune/neutral, attacks vs active skills',checks:'Status-specific caps and immunity, correct source/target, one registered event; do not bypass boss protections.'},
  heal:{route:'existing direct heal, target eligibility, cure and MND rules',baseline:'same full/injured allies and invalid target',checks:'Correct target/scale/condition, reserve snapshot for periodic, no cure or excess barrier not specified.'},
  support:{route:'existing buffs and target-action duration',baseline:'same action group and shutout case',checks:'Same-source refresh/extension; distinct target scope; no implicit skill costs or free action.'},
  mp:{route:'skillMp and existing transfer/restore; new provenance-aware expedition MP pool',baseline:'matched cases for actual transfer, generation, refunds, modifiers and excludes',checks:'No double-discount or refill-by-reentry; once/cap ownership and full/dead ally; source reduction and anti-loop checks.'},
  critical:{route:'existing crit roll, rate and crit-damage limits',baseline:'fixed RNG for crit and noncrit',checks:'Only proper action scope, limits 85% and x3; costs and wrong-answer correction intact.'},
};

// All uniquely unmatched #514 equipped designs. Explicit disposition prevents
// silently substituting behavior where name, index or shape only partly match.
const priority=`
warrior-P05 grouped same ordinal is conditional anti-defense (not sword-only permanent).
warrior-P06 status normal-hit bleed scope; do not use a weapon-skill-only bleed path.
warrior-P07 grouped slash share only within C50, not whole cast.
warrior-P08 grouped normal attack layer only, including offhand contracts.
monk-P09 reaction successful normal action follow-up and shared budget.
thief-A02 condition can reuse hit+dispel composition, not item steal or physical reflect.
thief-P02 condition first-action target state, not stealing odds.
thief-P06 status normal-hit poison; old ordinal enables dagger dual wield and must stay intact.
thief-P09 condition target not acted + dagger must both pass.
black_mage-A10 support MAG stat buff with target-action duration; keep separate paid focus.
black_mage-P06 status combine fire-component bonus with burn chance only, no implicit burn application.
black_mage-P09 grouped require tome; only direct offensive magic and the correct damage group.
white_mage-A09 heal friendly single heal; old ordinal attacks and dispels enemies.
white_mage-A11 heal friendly area cure; keep one status per design and define priority.
white_mage-P06 heal MND stat pipeline; not raw heal multiplier.
white_mage-P07 heal +healing with damage penalty, neither branch optional.
white_mage-P08 heal require staff, preserve MND rules and healing sources.
berserker-P03 grouped two-handed single-hit scope; old ordinal spends anger for MP discount.
samurai-P05 critical crit damage, not current ordinal LUK increase.
gladiator-P05 reaction evade-triggered counter, not on-duel-kill restoration.
gladiator-P06 reaction damage bonus only when a counter is valid, not sword dual-wield access.
executioner-P05 status scythe bleed chance; old ordinal is low-enemy-HP mitigation.
executioner-P06 reaction bleed-conditional follow-up, no re-trigger on its own hit.
ninja-P05 reaction speed success trigger + actual follow-up; ordinal buff is a clone-to-magic bonus.
ninja-P06 reaction evasion counter, prove no double reaction in the same slot.
assassin-P05 status status application rate, not successful hit granting evade.
assassin-P06 condition active poison synergy; cannot self-activate on the same hit.
witch-P05 condition status exploit gate; previous use is narrowly fear-dependent familiar damage.
witch-P07 status rate and magic damage penalty must land together.
onmyoji-P06 status restrict to authored sealing statuses and valid targets.
druid-A06 heal periodic recovery versus existing immediate harvest paid with seed growth.
druid-A10 heal recurring area recovery; per-recipient clock and no healer death leakage.
druid-P07 heal periodic positive and immediate penalty; verify separate paths.
gambler-P06 critical qualified gamble/critical effects need deterministic success controls.
apothecary-A06 status toxic offensive status, not an ally healing-item application.
apothecary-A10 status strengthen an existing DoT once; reapply only per new application.
apothecary-P02 status poison-specific route, not automatically generated consumable resource.
apothecary-P06 status poison/superpoison specialization; classify exact multiplier scope.
merchant-A01 mp creates target MP using expedition budget; old ordinal creates supply token/barrier.
merchant-A03 mp changes temporary MP consumption; old ordinal restores flat MP via token.
merchant-A04 mp team MP discount scope; old ordinal is single-target barrier.
merchant-A05 mp next use only and excludes true transfer/surcharge; old ordinal uses party item for HP.
merchant-P01 mp increase eligible supply effect, but true transfer reimburses no more than paid.
merchant-P05 mp party-wide max aggregation; old ordinal mitigates damage behind owner's barrier.
merchant-P06 mp discount with damage, healing and support penalties all represented.
demon_lord-P06 mp paid magic only; MP surcharge/target/bonus cap, no inference from existing flags.
sword_saint-P07 grouped normal positive and active weapon penalty, verify separate scopes.
sage-P06 grouped learn correct school scope/rates and preserve negative terms if any.
sage-P08 grouped multi-element minimum share and single-element penalty; C50 split is not mere count.
`.trim().split('\n').map(line=>{
  const [id,family,...rationale]=line.split(' ');
  assert(families[family],line);
  return [stableKey(id),{family,rationale:rationale.join(' ')}];
});

export function auditSkillCoverage(master){
  assert.equal(master.schemaVersion,1);
  assert.equal(master.publicEnabled,false);
  const runtime=load('combat-integration/skill-runtime-ledger.csv');
  const fromDesign=load('combat-integration/skill-design-ledger.csv');
  const runtimeById=new Map(runtime.map(r=>[r.runtime_id,r]));
  const masterById=new Map(master.skills.map(s=>[s.designId,s]));
  assert.equal(masterById.size,849);
  const runtimeUsed=new Set(master.skills.map(s=>s.legacyEvidence.runtimeId).filter(Boolean));
  assert.equal(runtimeUsed.size,697);
  const profiles=JSON.parse(read('integrated-builds-v3-20261212/build-profiles.json'));
  const uses=new Map();
  for(const p of profiles)for(const raw of [...p.active,...p.passive,...p.ultimate]){
    const id=stableKey(raw);assert(masterById.has(id),id);
    const rows=uses.get(id)??[]; rows.push(p.id); uses.set(id,rows);
  }
  const policies=new Map(priority);
  assert.equal(policies.size,49);
  const issues=fromDesign.filter(d=>ordinalCoverage.has(d.mapping)).map(d=>{
    const s=masterById.get(d.design_id);
    assert(s&&!s.legacyEvidence.runtimeId&&!s.legacyEvidence.safeForMigration,d.design_id);
    const old=runtimeById.get(d.ordinal_candidate);
    assert((d.mapping==='id_renamed_unconfirmed')===Boolean(old),d.design_id);
    const selectedBy=uses.get(d.design_id)??[], reviewer=policies.get(d.design_id);
    assert(Boolean(reviewer)===Boolean(selectedBy.length),d.design_id);
    return {designId:d.design_id,job:s.jobId,designName:s.name,kind:s.kind,
      designTarget:s.effectCandidate.target,designTrigger:s.effectCandidate.trigger,
      designTradeoff:s.effectCandidate.tradeoff,designEquipment:s.effectCandidate.equipment,
      designLv1:s.levels[0].effectText,selectedBy,
      ordinalReference:old?{id:old.runtime_id,name:old.name,claimedByMatchedDesign:runtimeUsed.has(old.runtime_id),
        description:old.current_description}:null,
      decision:old?'hold-semantic-review':'new-prototype-implementation',
      runtimeId:null,safeForMigration:false, review:reviewer??null};
  });
  assert.equal(issues.length,152);
  const ordinals=issues.filter(x=>x.ordinalReference);
  const selected=issues.filter(x=>x.selectedBy.length);
  return {scope:'Stage 7 verification only; no aliases registered; descriptive classification, not runtime implementation',
    counts:{missing:issues.length,ordinal:ordinals.length,newIds:issues.length-ordinals.length,
      claimedOrdinals:ordinals.filter(x=>x.ordinalReference.claimedByMatchedDesign).length,
      profiles:profiles.length,distinctBuildSkills:uses.size,
      unmatchedDistinctInBuilds:selected.length,unmatchedOccurrences:selected.reduce((n,x)=>n+x.selectedBy.length,0),
      buildsWithUnmatched:new Set(selected.flatMap(x=>x.selectedBy)).size,safeAliasesAdded:0},
    families,profileCoverage:profiles.map(p=>({
      id:p.id,unmatched:selected.filter(s=>s.selectedBy.includes(p.id)).map(s=>s.designId),
    })),issues};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  assert(process.argv[2],'usage: skill-handler-review.mjs <stage7 master JSON>');
  process.stdout.write(JSON.stringify(auditSkillCoverage(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2)+'\n');
}

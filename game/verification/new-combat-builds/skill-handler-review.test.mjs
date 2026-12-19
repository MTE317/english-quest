import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { auditSkillCoverage } from './skill-handler-review.mjs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';

const script=fileURLToPath(new URL('../combat-stage7/master.py',import.meta.url));
const master=JSON.parse(execFileSync('python3',[script],{encoding:'utf8',maxBuffer:16*1024*1024}));
const result=auditSkillCoverage(master);
const issues=new Map(result.issues.map(row=>[row.designId,row]));

test('unmatched designs are never promoted to aliases or overwrite claimed live IDs',async()=>{
  const data=await loadLiveData({legacySkillFixtures:true});
  assert.deepEqual(result.counts,{missing:152,ordinal:56,newIds:96,claimedOrdinals:16,
    profiles:18,distinctBuildSkills:197,unmatchedDistinctInBuilds:49,unmatchedOccurrences:59,
    buildsWithUnmatched:17,safeAliasesAdded:0});
  for(const row of result.issues){
    assert.equal(row.runtimeId,null);assert.equal(row.safeForMigration,false);
    if(!row.ordinalReference)continue;
    const live=data.skills.get(row.ordinalReference.id);
    assert(live,row.designId);assert.equal(live.name,row.ordinalReference.name,row.designId);
    assert.notEqual(live.name,row.designName,row.designId);
  }
});
test('runtime dual-wield access is distinct from proposed poison and the guard profile still requires effect checks',()=>{
  const row=issues.get('V2-thief-P06');
  assert.equal(row.ordinalReference.id,'thief_P06');
  assert.equal(row.ordinalReference.claimedByMatchedDesign,true);
  assert.equal(master.skills.find(s=>s.designId==='V2-thief-P07').legacyEvidence.runtimeId,'thief_P06');
  assert.match(row.designLv1,/毒/);
  assert.deepEqual(result.profileCoverage.find(b=>b.id==='guard').unmatched,[]);
  assert.match(result.scope,/not runtime implementation/);
});
test('all 49 prioritised skills are given independent handler families and test scopes; aliases remain disabled',()=>{
  const prioritized=result.issues.filter(s=>s.selectedBy.length);
  assert.equal(prioritized.length,49);
  for(const x of prioritized){
    assert(x.review?.rationale.length>15,x.designId);
    const route=result.families[x.review.family];
    assert(route?.route&&route?.baseline&&route?.checks,x.designId);
  }
  assert.equal(issues.get('V2-white_mage-A09').review.family,'heal');
  assert.equal(issues.get('V2-merchant-A01').review.family,'mp');
});

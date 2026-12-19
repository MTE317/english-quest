// Construct an alternate Stage 7 review input. No files are written unless the
// caller redirects stdout. Only four confirmed base MP increases are touched.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill } from '../../js/growth.js';

const [path,scaleArg]=process.argv.slice(2),scale=Number(scaleArg);
assert(path&&scaleArg!=null&&Number.isFinite(scale)&&scale>=0&&scale<=1,'usage: scale-early-mp-master.mjs <master> <scale:0..1>');
const master=JSON.parse(readFileSync(path,'utf8'));
assert.equal(master.schemaVersion,1);
assert.equal(master.publicEnabled,false);
const data=await loadLiveData({legacySkillFixtures:true}),g=createNewGame(data,defaultPartySpecs(data));
for(const id of ['warrior_A01','hunter_A01','black_mage_A01','white_mage_A01']){
  const s=data.skills.get(id),m=g.party.find(x=>x.job===s.job);
  const r=master.skills.find(row=>row.legacyEvidence.runtimeId===id&&row.legacyEvidence.mapping==='same_id_name');
  assert(m&&r&&s.name===r.name,id);
  const live=Array.from({length:r.levelMax},(_,i)=>effectiveSkill(data,{
    ...m,learned:[id],skillLevels:{[id]:i+1}
  },s).mp);
  // Equal baseline MP across ranks is required because the Phase 7 runtime
  // input in this controlled early trial accepts one proposed base per skill.
  assert(live.every(x=>x===3)&&r.baseMp===6,id+' no longer matches the measured base MP');
  r.baseMp=3+(6-3)*scale;
}
process.stdout.write(JSON.stringify(master)+'\n');

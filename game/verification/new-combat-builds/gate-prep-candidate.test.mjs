import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { learnedSkillLevel } from '../../js/growth.js';
import { createStage7 } from '../combat-stage7/runtime.mjs';
import { buyGatePrep } from './gate-prep-candidate.mjs';

const data=await loadLiveData({legacySkillFixtures:true}),source=createNewGame(data,defaultPartySpecs(data));
test('gate preparation waits for clear, spends AP, and avoids repurchase',()=>{
  const s=createStage7(data,source,{verification:true}),log=[];
  const point={battle:41,trip:8,questions:530};
  assert(s.game.party.some(m=>m.job==='white_mage'));
  for(const p of s.game.party)p.ap=600; // budget fixture only, not a route result
  buyGatePrep(s,log,point);
  assert.equal(log.length,0);
  s.game.cleared.map2_stoneguard_pass=1;
  buyGatePrep(s,log,point);
  const white=s.game.party.find(x=>x.job==='white_mage');
  assert(white.loadout.actions.includes('white_mage_A02'));
  assert.equal(learnedSkillLevel(white,s.data.skills.get('white_mage_A02')),3);
  const spent=log.filter(x=>x.member===s.game.party.indexOf(white)).reduce((a,b)=>a+b.cost,0);
  assert.equal(white.ap,600-spent);
  const prior=log.length;
  buyGatePrep(s,log,point);
  assert.equal(log.length,prior);
  assert(!source.cleared.map2_stoneguard_pass);
});

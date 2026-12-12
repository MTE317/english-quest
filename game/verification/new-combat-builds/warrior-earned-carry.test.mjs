import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contiguousRoutes} from './warrior-earned-carry.mjs';
const snapshot=(floor,battleNumber,trip=1,boss=false)=>({site:'x',floor,battleNumber,trip,
  battle:{enemies:[{boss}]}});
const input=(...bossStates)=>({seedStart:1,results:{case:{rate:.8,runs:[{bossStates}]}}});
test('only a first-floor, same-trip consecutive chain reaches the first authored boss',()=>{
  const s=snapshot;
  assert.equal(contiguousRoutes(input(s(1,5),s(2,6),s(3,7,1,true),s(4,8))).routes[0].stops.length,3);
  for(const bad of [input(s(1,5),s(2,7,1,true)),input(s(1,5),s(2,6,2,true)),input(s(2,5),s(3,6,1,true))]){
    assert.equal(contiguousRoutes(bad).routes.length,0);
    assert.equal(contiguousRoutes(bad).missing.length,1);
  }
});
test('stored matched evidence preserves per-floor MP/EX and reconciles provenance including wrong normals',()=>{
  const r=JSON.parse(readFileSync(new URL('./warrior-earned-carry-results.json',import.meta.url),'utf8'));
  assert.equal(r.rows.length,9);
  assert.deepEqual(r.missing,[]);
  for(const {control,candidate} of r.rows){
    assert.equal(control.entryMP,candidate.entryMP);
    assert.equal(control.entryEX,candidate.entryEX);
    assert(control.bossReached&&candidate.bossReached);
    for(const arm of [control,candidate]){
      const {normal,wrongNormalGain,actionOther,turn,turnLost,after,spent}=arm.mp;
      assert.equal(wrongNormalGain,0);
      assert.equal(arm.endMP,arm.entryMP+normal+actionOther+turn-turnLost+after-spent);
      for(let i=1;i<arm.floors.length;i++){
        const left=arm.floors[i-1],right=arm.floors[i];
        assert.equal(left.outMP,right.inMP);assert.equal(left.outEX,right.inEX);
      }
    }
  }
  const gate=r.rows.find(x=>x.naturalSeed===2&&x.site==='map2_forest_king_gate');
  assert.deepEqual([gate.control.bossWon,gate.candidate.bossWon],[true,false]);
  assert.deepEqual([gate.control.floors.at(-1).inMP,gate.candidate.floors.at(-1).inMP],[11,5]);
});

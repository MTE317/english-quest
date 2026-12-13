import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {apAward,apVariants,withApCosts} from './ap-variants.mjs';

test('AP candidate preserves ineligible members and does not increase native awards',()=>{
  for (const variant of apVariants) for(let star=1;star<=7;star++){
    assert.equal(apAward(0,star,variant),0);
    for(let native=1;native<200;native++){
      const actual=apAward(native,star,variant);
      assert(Number.isInteger(actual)&&actual>=0&&actual<=native);
      if(star<4&&['A','D','E','F'].includes(variant)) assert.equal(actual,native);
    }
  }
  assert.deepEqual(apVariants.map(v=>apAward(55,7,v)),[55,41,28,33,55,38]);
  assert.equal(apAward(19,7,'F'),19);
  assert.throws(()=>apAward(0,1,'?'),/Unknown/);
});
test('AP E adjusts only refreshed upgrade fees, without adding skill levels or mutating fee objects',async()=>{
  const native=await loadLiveData();
  const probe=withApCosts({...native,skills:new Map(native.skills)},'E');
  let refreshed=0;
  for(const [id,skill] of native.skills){
    const candidate=probe.skills.get(id);
    if(!skill.skillRefreshVersion){assert.equal(candidate,skill);continue;}
    refreshed++;
    assert.equal(candidate.apToLearn,skill.apToLearn);
    assert.equal(candidate.cost,skill.cost);
    assert.deepEqual(candidate.effect.levels.map(l=>l.ap),[10,15,30,45].slice(0,skill.effect.levels.length));
    assert.deepEqual(candidate.effect.levels.map(l=>l.effect),skill.effect.levels.map(l=>l.effect));
  }
  assert.equal(refreshed,849);
});

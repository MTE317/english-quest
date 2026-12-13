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

test('ultimate eligibility uses configured costs, not a saved spending history',async()=>{
  const {refreshUltimateTraining,learnBlock}=await import('../../js/growth.js');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const data=await loadLiveData();
  const e=withApCosts({...data,skills:new Map(data.skills)},'E');
  const warrior=createNewGame(data,defaultPartySpecs(data)).party.find(m=>m.job==='warrior');
  const ids=['V2-warrior-A02','V2-warrior-A04','V2-warrior-P02'];
  const member={...warrior,learned:ids,skillLevels:{[ids[0]]:4},ap:59};
  const final=[...data.skills.values()].find(s=>s.job==='warrior'&&s.isFinal&&s.skillRefreshVersion);
  assert.match(refreshUltimateTraining(data,member,final).text,/AP 95\/80/);
  assert.match(refreshUltimateTraining(e,member,e.skills.get(final.id)).text,/AP 100\/80/);
  assert.equal(refreshUltimateTraining(e,member,e.skills.get(final.id)).met,true);
  assert.match(learnBlock(e,member,e.skills.get(final.id)),/AP/);
  assert.equal(learnBlock(e,{...member,ap:60},e.skills.get(final.id)),'');
});

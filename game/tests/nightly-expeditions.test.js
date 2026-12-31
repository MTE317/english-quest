import assert from 'node:assert/strict';
import test from 'node:test';
import {options,prepareFixture,expedition} from '../verification/nightly-20261231/expeditions.mjs';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';

test('night expedition argument validation rejects invalid settings',()=>{
  const a=options(['--out','ignore','--stars','2,1,2','--accuracy','.95','--quality','3','--supplies','5,7,3']);
  assert.deepEqual(a.stars,[1,2]);assert.deepEqual(a.supplies,[5,7,3]);
  assert.equal(a.accuracy,.95);assert.equal(a.quality,3);
  for(const args of [['--accuracy','1.1'],['--stars','13'],['--quality','4'],['--runs','0'],
    ['--seed','-1'],['--stones','arbitrary'],['--supplies','1,2'],['--items','{"bad":-1}']])
    assert.throws(()=>options(['--out','ignore',...args]));
});

test('native expedition replays fixed kit with no resource refill and identical seed output',{timeout:180000},async()=>{
  const d=await loadPublicGameData();
  const cfg=options(['--out','ignore','--stars','1','--runs','1','--recovery','threshold',
    '--stones','standard','--accuracy','.8']);
  const fixture=prepareFixture(d,1,cfg);
  const untouched=structuredClone(fixture);
  const site=d.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  assert(site);
  const first=expedition(d,site,fixture,cfg,0),again=expedition(d,site,fixture,cfg,0);
  assert.deepEqual(first,again);
  assert.deepEqual(fixture,untouched);
  assert(first.routeBattles>0);
  assert(first.questions>=first.correct&&first.correct>=0);
  assert(first.battles.every(x=>Number.isInteger(x.questions)&&x.questions>0));
  assert(['clear','loss'].includes(first.outcome));
  for(const id of Object.keys(fixture.supplies.items))
    assert((first.fieldUse[id]??0)+(first.battleUse[id]??0)<=fixture.supplies.items[id]);
  assert.equal(first.battles.reduce((n,x)=>n+x.questions,0),first.questions);
  assert.equal(first.battles.filter(x=>x.outcome==='win').length,first.won);
  assert(first.arrival.hp>=0&&first.arrival.mp>=0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCandidate, compositionSpecs, createSnapshotCollector } from './snapshot-catalog.mjs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame } from '../../js/game-state.js';

const good={star:7,core:[
 {member:0,slot:'weapon',id:'test-weapon',rarity:'legendary',enh:5},
 {member:1,slot:'body',id:'test-body',rarity:'artifact',enh:2},
],skillUpgrades:3,support:true,prepared:['resist_fire_7'],rerolls:2,inherited:2,skillSlots:14};
test('observed candidates require native growth and paid types',()=>{
 for(const stage of ['S1','S2','S3','S4'])assert(detectCandidate({...good,stage}));
 assert.equal(detectCandidate({...good,core:[],stage:'S1'}),false);
 assert.equal(detectCandidate({...good,core:good.core.map(x=>({...x,enh:0})),stage:'S2'}),false);
 assert(detectCandidate({...good,core:good.core.map(x=>({...x,enh:0})),stage:'S2',priorEnhanced:true}));
 assert.equal(detectCandidate({...good,stage:'S3',prepared:[]}),false);
 assert.equal(detectCandidate({...good,stage:'S4',inherited:0}),false);
});
test('the five compositions can be restored as six legal starting characters',async()=>{
 const d=await loadLiveData({publishEquipment:true});
 const seen=new Set();
 for(const composition of ['balanced','physical','magic','defense','control']){
  const game=createNewGame(d,compositionSpecs(d,composition));
  assert.equal(game.party.length,6);
  assert(game.party.every(member=>d.jobsById.get(member.job)?.tier==='base'));
  seen.add(game.party.map(m=>m.job).join('/'));
 }
 assert.equal(seen.size,5);
});

test('native entry state is immutable and does not spend unsettled rewards',async()=>{
 const d=await loadLiveData({publishEquipment:true});
 const g=createNewGame(d,compositionSpecs(d,'balanced'));
 const collect = createSnapshotCollector(d,g,'standard',2654435761,{});
 const starting=g.party[0].ap;
 const funds=g.gold;
 collect.arrive(1,'map1_grassland',g,{earned:{gold:200},backpack:{materials:{mana_star_1:1},gear:[{}]},worldSeason:'spring'},{battles:0,trips:1,asked:0});
 const snap=collect.finish()[0];
 g.party[0].loadout.passives.push('replacement');
 assert(!snap.members[0].loadout.passives.includes('replacement'));
 assert(!snap.game.party[0].loadout.passives.includes('replacement'));
 assert.equal(snap.seedIndex,1);
 assert.equal(snap.goldSpendable,funds-200);
 assert.equal(snap.metrics.apRemaining[0],starting);
 assert.equal(snap.source.pending.materials.mana_star_1,1);
});

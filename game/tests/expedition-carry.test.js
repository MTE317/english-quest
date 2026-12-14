import test from 'node:test';
import assert from 'node:assert/strict';
import { expeditionCarry } from '../js/ui/expedition-carry.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data = await loadLiveData();
const a = [...data.equipment.values()].find(x => !x.unique && x.slot === 'weapon');
const named = [...data.equipment.values()].find(x => x.unique);
const fixture = () => ({
  game:{items:{return_feather:1},gold:90,storage:{gear:[{id:a.id}],materials:{x:9}}},
  run:{worldVersion:2,worldLayout:'map1',state:'ready',pendingLoot:[],
    backpack:{gear:[{id:a.id,uid:'1',rarity:'common'},{id:a.id,uid:'2',rarity:'legendary'},
      {id:named.id,uid:'3',rarity:'rare'}],materials:{x:3,y:2}},earned:{gold:33}},
});

test('累積戦利品だけを数え、高レアと固有を別扱いする。セーブには書き込まない',()=>{
  const {game,run}=fixture();
  const copy=structuredClone({game,run});
  const s=expeditionCarry(data,game,run);
  assert.deepEqual([s.gear.length,s.materials,s.gold,s.feather],[3,5,33,1]);
  assert.deepEqual(s.highlights.map(r=>[r.rarity,r.unique]),[['legendary',false],['rare',true]]);
  assert.deepEqual(s.returnIds,['return_feather']);
  assert.deepEqual({game,run},copy);
});

test('羽の残数と使用可否を分け、戦闘・獲得整理・踏破・閲覧専用で起動しない',()=>{
  const {game,run}=fixture();
  for (const p of [{battle:{}},{pendingLoot:[{}]},{state:'loot'},{state:'cleared'}]) {
    const s=expeditionCarry(data,game,{...run,...p});
    assert.equal(s.feather,1);
    assert.deepEqual(s.returnIds,[]);
    assert.notEqual(s.featherStatus,'使用できます');
  }
  assert.equal(expeditionCarry(data,game,run,true).featherStatus,'閲覧専用');
  assert.deepEqual(expeditionCarry(data,game,run,true).returnIds,[]);
  assert.equal(expeditionCarry(data,{items:{}},run).featherStatus,'なし');
});

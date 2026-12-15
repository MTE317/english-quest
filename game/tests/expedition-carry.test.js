import test from 'node:test';
import assert from 'node:assert/strict';
import { expeditionCarry } from '../js/ui/expedition-carry.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data = await loadLiveData();
const fixture = () => ({
  game: {items:{return_feather:1}},
  run: {worldVersion:2,worldLayout:'map1',state:'ready',pendingLoot:[]},
});

test('使用できる帰還の羽の残数と操作を返し、セーブには書き込まない',()=>{
  const {game,run}=fixture();
  const copy=structuredClone({game,run});
  assert.deepEqual(expeditionCarry(data,game,run), {
    feather:1, returnIds:['return_feather'], featherStatus:'使用できます',
  });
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

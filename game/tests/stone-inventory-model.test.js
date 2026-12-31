import test from 'node:test';
import assert from 'node:assert/strict';
import { magicStoneCatalog as catalog, magicStoneCapacity } from '../js/magic-stone-catalog.js';
import { stoneOwnershipRows, inventoryRows, filterInventoryRows, ownershipText } from '../js/ui/stone-inventory-model.js';
import { planMagicStoneCommand } from '../js/magic-stone-transactions.js';

const fire='gem_blade_elem_fire_low', ice='gem_blade_elem_ice_low', focus='gem_focus_elem_fire_low', high='gem_all_phys_slash_high';
const row=(n,itemId,ownerMemberId=null,slotIndex=null)=>({uid:'ms:'+n,itemId,ownerMemberId,slotIndex});
const fixture=()=>({party:[{id:'a',name:'A',lv:1},{id:'b',name:'B',lv:40}],
  gold:100,storage:{materials:{}},magicStoneV1:{schemaVersion:1,nextUid:8,revision:0,receipts:[],instances:[
    row(1,fire,'a',0),row(2,ice),row(3,ice),row(4,ice,'b',0),row(5,focus),row(6,high),row(7,'retired-example')
  ]}});
const context={weaponGroup:()=> 'blade'};
function model(game,id,slot,replaceUid){
  const ownership=stoneOwnershipRows(game);
  const actual=game.party.find(m=>m.id===id);
  const member={memberId:id,weaponGroup:'blade',capacity:magicStoneCapacity(actual.lv),
    slots:ownership.flatMap(r=>r.equipped).filter(s=>s.ownerMemberId===id)};
  return inventoryRows({ownership},game.party,member,slot,replaceUid);
}
test('all ownership preserved including unknown, grouping by itemId and independent filters',()=>{
  const game=fixture(),before=structuredClone(game);
  const owned=stoneOwnershipRows(game),iceRow=owned.find(r=>r.key===ice);
  assert.equal(owned.reduce((n,r)=>n+r.count,0),7);
  assert.equal(iceRow.count,3);
  assert.equal(ownershipText(iceRow),'総所持 3個 ／ 未装着 2個 ／ 装着中 1個');
  const rows=model(game,'a',1);
  assert.equal(rows.length,4);
  assert.ok(rows.every(r=>!r.ok),'full capacity does not make items disappear by default');
  assert.equal(filterInventoryRows(rows,{}).length,4);
  assert.equal(filterInventoryRows(rows,{only:true}).length,0);
  assert.equal(filterInventoryRows(rows,{owner:'self'}).map(r=>r.key).join(),fire);
  assert.equal(filterInventoryRows(rows,{owner:'other'}).map(r=>r.key).join(),ice);
  assert.deepEqual(filterInventoryRows(rows,{owner:'other'})[0].choices.map(s=>s.uid),['ms:4']);
  assert.ok(filterInventoryRows(rows,{owner:'loose'}).every(r=>r.choices.every(s=>s.ownerMemberId===null)));
  assert.equal(filterInventoryRows(rows,{rank:'high'}).map(r=>r.key).join(),high);
  assert.equal(filterInventoryRows(rows,{group:'focus'}).map(r=>r.key).join(),focus);
  assert.deepEqual(game,before);
});
test('one-slot replacement previews actual remaining capacity, exclusivity, group and source',()=>{
  const game=fixture(),rows=model(game,'a',0,'ms:1');
  assert.equal(rows.find(r=>r.key===ice).ok,true);
  assert.equal(rows.find(r=>r.key===fire).ok,false);
  assert.match(rows.find(r=>r.key===focus).reason,/主武器/);
  assert.match(rows.find(r=>r.key===high).reason,/容量/);
  for(const from of [null,'b']){
    const uid=from?'ms:4':'ms:2',cmd={type:'replace',uid,from,memberId:'a',slotIndex:0,replaceUid:'ms:1',requestId:'replace',expectedRevision:0};
    const before=structuredClone(game);
    const {nextGame,result}=planMagicStoneCommand(game,context,cmd);
    assert.deepEqual(game,before);
    const byUid=id=>nextGame.magicStoneV1.instances.find(s=>s.uid===id);
    assert.equal(byUid('ms:1').ownerMemberId,null);
    assert.equal(byUid(uid).ownerMemberId,'a');
    assert.equal(byUid(uid).slotIndex,0);
    assert.equal(nextGame.magicStoneV1.instances.length,7);
    assert.deepEqual(result.returned,['ms:1']);
    assert.equal(nextGame.gold,game.gold);
    assert.equal(planMagicStoneCommand(nextGame,context,cmd).replayed,true);
    for(const patch of [{uid:'ms:5'},{uid:'ms:6'},{replaceUid:'ms:4'},{slotIndex:1},{from:'wrong'},{uid:'ms:1',from:'a'},{expectedRevision:1}]){
      assert.throws(()=>planMagicStoneCommand(game,context,{...cmd,...patch}));
      assert.deepEqual(game,before);
    }
  }
});
test('every known item is groupable without loss and no recipe progress gates ownership',()=>{
  const game={party:[],magicStoneV1:{instances:catalog.listItems().map((x,i)=>row(i+1,x.itemId))}};
  const rows=stoneOwnershipRows(game);
  assert.equal(rows.length,738);
  assert.ok(rows.every(r=>r.count===1&&r.loose.length===1&&r.equipped.length===0));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { FIXED_EQUIPMENT_SCHEMA } from '../js/fixed-equipment.js';
import { fixedGearView } from '../js/ui/fixed-equipment-bridge.js';
import { fixedGearDetails, fixedDisplayName, fixedHandsLabel } from '../js/ui/fixed-gear-card.js';
import { equipmentIconKey } from '../js/ui/equipment-icons.js';
import { fixedGearDefinition } from '../js/fixed-equipment-combat.js';
import { createLootIcons } from '../js/ui/victory-view.js';
import { fixedCatalogView, fixedStorageView, magicStoneCatalogView } from '../js/ui/new-equipment-view.js';
import { stoneEffectText, stoneWorkshop, stoneEquipment } from '../js/ui/stone-view.js';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';

const data = await loadPublicGameData();
const gear = (id, quality=1, uid=1) => ({id,uid,quality,equipmentSchema:FIXED_EQUIPMENT_SCHEMA});
class TestNode {
  constructor(text='') { this.text=text; this.attrs={}; this.children=[]; }
  setAttribute(k,v) { this.attrs[k]=String(v); }
  addEventListener(k,fn) { this['on'+k]=fn; }
  click() { this.onclick(); }
  showModal() { this.open=true; }
  close() { this.open=false; this.onclose(); }
  remove() { document.body.children=document.body.children.filter(n=>n!==this); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children=nodes; }
  get textContent() { return this.text+this.children.map(n=>n.textContent).join(''); }
  find(fn) { return [this,...this.children.flatMap(n=>n.find(fn))].filter(fn); }
}
const icons = root => root.find(n=>n.attrs['data-item-icon']).map(n=>n.attrs['data-item-icon']);
const details = item => fixedGearDetails(data,fixedGearView(data,item));

test('魔石の各画面は簡潔な効果を表示し、全体通常攻撃の武器詳細には補足を残す', t => {
  const old = {Node:globalThis.Node,document:globalThis.document};
  t.after(()=>Object.assign(globalThis,old));
  globalThis.Node=TestNode;
  globalThis.document={body:new TestNode(),createElement:()=>new TestNode(),createTextNode:text=>new TestNode(text)};
  const game = createNewGame(data, defaultPartySpecs(data));
  game.magicStoneRecipeProgress={star:12,pendingFrom:null};
  const items = magicStoneCatalog.listItems();
  const notes = items.filter(i=>i.exclusive==='proc').map(i=>stoneEffectText(i));
  assert.ok(notes.length);
  for (const note of notes) {
    assert.equal(note.length,1);
    assert.match(note[0], /の追加付与率 \d+%$/);
  }
  const pages = Array.from({length:Math.ceil(items.length/24)}, (_,page) =>
    magicStoneCatalogView(data, {game}, {page}).textContent).join('');
  for (const note of new Set(notes.map(n=>n[0]))) assert.ok(pages.includes(note), note);
  assert.doesNotMatch(pages,/実HPを削った|表示値は耐性|技の失敗率/);
  const bind=magicStoneCatalog.item('gem_blade_proc_bind_low');
  const expected=stoneEffectText(bind)[0];
  game.magicStoneV1.instances=[{uid:'ms:1',itemId:bind.itemId,ownerMemberId:null,slotIndex:null}];
  game.magicStoneV1.nextUid=2;
  for(const view of [
    stoneWorkshop(data,{game},{group:'blade',rank:'low',key:bind.itemId},()=>{}),
    stoneEquipment(data,{game},game.party[0],{itemId:bind.itemId},()=>{}),
    fixedStorageView(data,game,{inventoryTab:'gear',inventoryViews:{gear:{category:'stone'}}}),
  ]){
    assert.ok(view.textContent.includes(expected),expected);
    assert.doesNotMatch(view.textContent,/実HPを削った|表示値は耐性|技の失敗率/);
  }
  const weapons = data.fixedEquipmentCatalog.models.filter(m=>m.fixed.normal_all_pct);
  assert.ok(weapons.length);
  for (const m of weapons) assert.match(details(gear(m.id)).textContent, /各対象.*補正後.*30%/);
});

test('全装備の品質別詳細は装備枠と同じアイコンを使い、内部名や設計メモを出さない', t=>{
  const old = {Node:globalThis.Node,document:globalThis.document};
  t.after(()=>Object.assign(globalThis,old));
  globalThis.Node=TestNode;
  globalThis.document={body:new TestNode(),createElement:()=>new TestNode(),createTextNode:text=>new TestNode(text)};
  const seen=new Set();
  for(const model of data.fixedEquipmentCatalog.models){
    for(let q=0;q<4;q++){
      const item=gear(model.id,q);
      const panel=details(item);
      if(model.slot==='weapon'){
        assert.equal(fixedHandsLabel(fixedGearView(data,item)),model.fixed.hands===1?'片手':'両手');
        assert.ok(panel.textContent.includes(model.fixed.hands===1?'片手':'両手'));
      }
      const key=equipmentIconKey(fixedGearDefinition(data,item),data);
      assert.ok(key,model.id);
      assert.deepEqual(icons(panel),[key],model.id);
      seen.add(key);
      assert.doesNotMatch(panel.textContent,/undefined|NaN|none|[a-z]{3,}|[12]手|pt/);
      if(model.fixed.tradeoff)assert.ok(!panel.textContent.includes(model.fixed.tradeoff));
      for(const value of Object.values(model.qualityBase[q]))assert.ok(panel.textContent.includes(String(value)));
    }
  }
  assert.equal(seen.size,36);
  assert.match(details(gear('cloak_null_s8')).textContent,/無属性ダメージ22%軽減光ダメージ12%増加/);
  assert.match(details(gear('cloak_fire_s2')).textContent,/炎ダメージ20%軽減氷ダメージ8%増加/);
  assert.match(details(gear('acc_status_venom_s2')).textContent,/毒・猛毒の付与率30%軽減/);
  assert.match(details(gear('weapon_katana_1h_s1')).textContent,/会心率\+5%/);
  assert.match(details(gear('weapon_bow_2h_s1')).textContent,/命中率\+6%/);
  assert.match(details(gear('small_shield_s1')).textContent,/回避率\+2%/);
  assert.match(details(gear('acc_special_fury_s4')).textContent,/ダメージ \+6%.*受けるダメージ \+10%/);

  const fan=gear('weapon_fan_1h_s1'), charm=gear('acc_stat_mp_s1',0,2);
  const loot=createLootIcons(data,{gear:[fan,charm,{...fan,uid:3}]});
  const tiles = root => root.find(n=>n.attrs['aria-haspopup']==='dialog');
  const buttons=tiles(loot);
  assert.equal(buttons.length,2);
  assert.match(buttons[0].textContent,/×2/);
  assert.doesNotMatch(loot.textContent,/武器威力|最大MP/);
  assert.equal(document.body.children.length,0);
  const inspect=tile=>{
    tile.click();
    assert.equal(document.body.children.length,1);
    const dialog=document.body.children[0];
    assert.ok(dialog.open);
    return dialog;
  };
  const first=inspect(buttons[0]);
  assert.ok(first.textContent.includes(fixedDisplayName(fixedGearView(data,fan).name)));
  assert.match(first.textContent,/片手.*武器威力39魔法・回復補助26.*無属性.*行動速度\+10%/);
  assert.match(buttons[0].textContent,/片手/);
  assert.match(buttons[0].attrs['aria-label'],/片手/);
  assert.deepEqual(icons(first),['fan']);
  first.close();
  const second=inspect(buttons[1]);
  assert.ok(second.textContent.includes(fixedGearView(data,charm).name));
  assert.match(second.textContent,/最大MP10/);
  assert.doesNotMatch(second.textContent,/片手|両手/);
  assert.deepEqual(icons(second),['accessory']);
  second.close();
  assert.deepEqual(icons(loot),['fan','accessory']);
  const game={storage:{gear:[fan]},party:[],catalog:{gear:[fan.id]}};
  const storage=fixedStorageView(data,game,{});
  assert.deepEqual(icons(storage),['fan']);
  const lockedView=inspect(tiles(storage)[0]);
  assert.doesNotMatch(lockedView.textContent,/保護する|保護解除/);
  lockedView.close();
  const calls=[];
  game.storage.gear.push({...fan,uid:99});
  const editable=fixedStorageView(data,game,{},(...args)=>calls.push(args));
  const copy=inspect(tiles(editable)[1]);
  assert.equal(calls.length,0);
  copy.find(n=>n.onclick && n.textContent==='保護する')[0].click();
  assert.deepEqual(calls,[[99,true]]);
  assert.equal(document.body.children.length,0);
  const catalog=fixedCatalogView(data,game,{});
  assert.deepEqual(icons(catalog),['fan']);
  assert.equal(tiles(catalog).length,1);
  const guide=inspect(tiles(catalog)[0]);
  assert.match(guide.textContent,/品質\+0\+1\+2\+3武器威力32394552/);
  guide.close();
  assert.ok(!catalog.textContent.includes(fixedGearView(data,charm).name));
});

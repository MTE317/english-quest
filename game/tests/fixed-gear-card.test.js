import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { FIXED_EQUIPMENT_SCHEMA } from '../js/fixed-equipment.js';
import { fixedGearView } from '../js/ui/fixed-equipment-bridge.js';
import { fixedGearDetails } from '../js/ui/fixed-gear-card.js';
import { equipmentIconKey } from '../js/ui/equipment-icons.js';
import { fixedGearDefinition } from '../js/fixed-equipment-combat.js';
import { createLootIcons } from '../js/ui/victory-view.js';
import { fixedCatalogView, fixedStorageView } from '../js/ui/new-equipment-view.js';

const data = await loadLiveData({fixedEquipmentPublicRelease:true});
const gear = (id, quality=1, uid=1) => ({id,uid,quality,equipmentSchema:FIXED_EQUIPMENT_SCHEMA});
class TestNode {
  constructor(text='') { this.text=text; this.attrs={}; this.children=[]; }
  setAttribute(k,v) { this.attrs[k]=String(v); }
  addEventListener(k,fn) { this[k]=fn; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children=nodes; }
  get textContent() { return this.text+this.children.map(n=>n.textContent).join(''); }
  find(fn) { return [this,...this.children.flatMap(n=>n.find(fn))].filter(fn); }
}
const icons = root => root.find(n=>n.attrs['data-item-icon']).map(n=>n.attrs['data-item-icon']);
const details = item => fixedGearDetails(data,fixedGearView(data,item));

test('全装備の品質別詳細は装備枠と同じアイコンを使い、内部名や設計メモを出さない', t=>{
  const old = {Node:globalThis.Node,document:globalThis.document};
  t.after(()=>Object.assign(globalThis,old));
  globalThis.Node=TestNode;
  globalThis.document={createElement:()=>new TestNode(),createTextNode:text=>new TestNode(text)};
  const seen=new Set();
  for(const model of data.fixedEquipmentCatalog.models){
    for(let q=0;q<4;q++){
      const item=gear(model.id,q);
      const panel=details(item);
      const key=equipmentIconKey(fixedGearDefinition(data,item),data);
      assert.ok(key,model.id);
      assert.deepEqual(icons(panel),[key],model.id);
      seen.add(key);
      assert.doesNotMatch(panel.textContent,/undefined|NaN|none|[a-z]{3,}|[12]手/);
      if(model.fixed.tradeoff)assert.ok(!panel.textContent.includes(model.fixed.tradeoff));
      for(const value of Object.values(model.qualityBase[q]))assert.ok(panel.textContent.includes(String(value)));
    }
  }
  assert.equal(seen.size,36);
  assert.match(details(gear('cloak_null_s8')).textContent,/属性耐性無属性 \+22pt弱点光 -12pt/);
  assert.match(details(gear('acc_special_fury_s4')).textContent,/ダメージ \+6%.*受けるダメージ \+10%/);

  const fan=gear('weapon_fan_1h_s1'), charm=gear('acc_stat_mp_s1',0,2);
  const loot=createLootIcons(data,{gear:[fan,charm,{...fan,uid:3}]});
  const buttons=loot.find(n=>n.attrs['aria-pressed']);
  assert.equal(buttons.length,2);
  assert.equal(buttons[0].attrs['aria-pressed'],'true');
  assert.match(buttons[0].textContent,/×2/);
  assert.match(loot.textContent,/扇（片手）.*武器威力39魔法・回復補助26.*無属性.*行動速度\+10%/);
  buttons[1].click();
  assert.equal(buttons[0].attrs['aria-pressed'],'false');
  assert.match(loot.textContent,/護符.*最大MP10/);
  assert.deepEqual(icons(loot),['fan','accessory','accessory']);
  const game={storage:{gear:[fan]},party:[],catalog:{gear:[fan.id]}};
  assert.deepEqual(icons(fixedStorageView(data,game,{})),['fan']);
  const catalog=fixedCatalogView(data,game,{});
  assert.deepEqual(icons(catalog),['fan']);
  assert.match(catalog.textContent,/品質\+0\+1\+2\+3武器威力32394552/);
  assert.doesNotMatch(catalog.textContent,/魔力の護符/);
});

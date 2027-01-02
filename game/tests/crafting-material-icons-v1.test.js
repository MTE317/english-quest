import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadLiveData,loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {CRAFT_MATERIAL_ROWS} from '../js/crafting-loot-v1-data.js';
import {LEGEND_DROPS} from '../js/boss-crafting-v1-data.js';
import {CRAFT_MATERIAL_ICONS} from '../js/ui/crafting-material-icons-v1-data.js';
import {materialIconKey,materialIcon} from '../js/ui/item-icons.js';
import {magicMaterialPresentation} from '../js/ui/magic-material-disclosure.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
const dataPromise=loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true});
class NodeMock {
  constructor(tag){this.tag=tag;this.attrs={};this.children=[];}
  append(...c){this.children.push(...c);}
  setAttribute(k,v){this.attrs[k]=String(v);}
  addEventListener(){}
}
test('494 new names and icons: no duplicate name against entire current material master, full deterministic mapping',async t=>{
  const [d,p]=await Promise.all([dataPromise,loadPublicGameData()]);
  const rows=[...CRAFT_MATERIAL_ROWS.map(r=>[r[0],r[1]]),...LEGEND_DROPS.map(r=>[r.id,r.name])];
  assert.equal(rows.length,494);
  const nameCounts=new Map();
  for(const def of d.materials.values())nameCounts.set(def.name,(nameCounts.get(def.name)??0)+1);
  const map=new Map(CRAFT_MATERIAL_ICONS.map(r=>[r[0],r]));
  assert.equal(map.size,494);
  const old={document:globalThis.document,Node:globalThis.Node};
  globalThis.Node=NodeMock;globalThis.document={createElement:tag=>new NodeMock(tag),createTextNode:()=>new NodeMock('#text')};
  t.after(()=>Object.assign(globalThis,old));
  for(const [id,name] of rows){
    assert.equal(d.materials.get(id).name,name);
    assert.equal(nameCounts.get(name),1);
    assert.ok(name.length>=4&&name.length<=18&&!/TODO|仮称/.test(name));
    assert.equal(p.materials.has(id),false);
    assert.equal(materialIconKey(id),id);
    const [,cell,hue,saturation]=map.get(id);
    assert.ok(cell>=0&&cell<49&&Number.isInteger(cell)&&Number.isInteger(hue)&&saturation>0);
    const icon=materialIcon(d.materials.get(id),id);
    assert.equal(icon.attrs['data-item-icon'],id);
    assert.match(icon.attrs.style,/unique-materials\.png/);
    assert.ok(icon.attrs.style.includes('filter:hue-rotate('+hue+'deg)'));
    assert.ok(icon.attrs.style.includes((-32*(cell%7))+'px '+(-32*Math.floor(cell/7))+'px'));
  }
  assert.equal(materialIconKey('unknown-material'),'material');
  assert.ok(!materialIcon('material').attrs.style.includes('filter:'));
  execFileSync(process.execPath,[fileURLToPath(new URL('../verification/crafting-v1/material-icons.mjs',import.meta.url)),'--check']);
});
test('material art respects existing disclosure and acquired legend survives stock consumption',async()=>{
  const d=await dataPromise,g=createNewGame(d,defaultPartySpecs(d));
  g.storage.materials={};g.discoveredMaterials={};
  const rare=CRAFT_MATERIAL_ROWS.find(r=>r[3]==='rare')[0],legend=LEGEND_DROPS[0].id;
  for(const id of [rare,legend]){
    const before=magicMaterialPresentation(d,g,id);
    assert.equal(before.iconId,'material');
    assert.doesNotMatch(before.label,new RegExp(d.materials.get(id).name));
    g.storage.materials[id]=1;
    assert.equal(magicMaterialPresentation(d,g,id).iconId,id);
    g.discoveredMaterials[id]=true;delete g.storage.materials[id];
    assert.equal(magicMaterialPresentation(d,g,id).iconId,id);
  }
});

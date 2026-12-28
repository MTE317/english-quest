import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MATERIAL_ICON_COLUMNS, MATERIAL_ICON_IDS, MATERIAL_ATLAS_IDS } from '../js/ui/material-icon-atlas.js';
import { materialIcon, materialIconKey, spriteIcon, ITEM_SPRITES } from '../js/ui/item-icons.js';
import { materialASite, jewelId } from '../js/material-economy-a.js';
import { equipStone, imprintStone } from '../js/adventure-stones-v3.js';
import { stoneProfileView } from '../js/ui/drop-refresh-catalog.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { departureAdventureV4 } from '../js/ui/adventure-effects-view.js';

const data=await loadLiveData();
const width=MATERIAL_ICON_COLUMNS*32, height=Math.ceil(MATERIAL_ATLAS_IDS.length/MATERIAL_ICON_COLUMNS)*32;
test('live material registry has a dedicated sprite for each of 164 IDs; gold is not a material',()=>{
  assert.equal(data.materials.size,164);
  assert.equal(MATERIAL_ICON_IDS.length,164);
  assert.equal(MATERIAL_ATLAS_IDS.length,165);
  assert.deepEqual(new Set(MATERIAL_ICON_IDS),new Set(data.materials.keys()));
  for(const [id,def] of data.materials){
    assert.equal(materialIconKey(def),id);
    assert.equal(materialIconKey(null,id),id);
  }
  assert.equal(MATERIAL_ATLAS_IDS.at(-1),'gold');
  assert.equal(materialIconKey('enhancement_stone_5'),'stone');
  assert.equal(materialIconKey('essence_fire_1'),'essence');
  assert.equal(materialIconKey('not_a_material'),'material');
});
test('atlas contains 165 different 32px pixel sprites with binary alpha, no empty or duplicate material artwork',()=>{
  const png=readFileSync(new URL('../art/items/material-icons.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),width);
  assert.equal(png.readUInt32BE(20),height);
  assert.equal(png[24],8);assert.equal(png[25],6);
  const chunks=[];
  for(let pos=8;pos<png.length;){
    const len=png.readUInt32BE(pos);
    if(png.toString('ascii',pos+4,pos+8)==='IDAT')chunks.push(png.subarray(pos+8,pos+8+len));
    pos+=len+12;
  }
  const raw=inflateSync(Buffer.concat(chunks)),stride=width*4+1;
  assert.equal(raw.length,stride*height);
  for(let y=0;y<height;y++)assert.equal(raw[y*stride],0);
  const hashes=new Set();
  for(let i=0;i<(width/32)*(height/32);i++){
    const cell=Buffer.alloc(32*32*4);
    let count=0;
    for(let y=0;y<32;y++){
      const offset=(Math.floor(i/MATERIAL_ICON_COLUMNS)*32+y)*stride+1+(i%MATERIAL_ICON_COLUMNS)*128;
      raw.copy(cell,y*128,offset,offset+128);
    }
    for(let p=0;p<cell.length;p+=4){
      assert.ok([0,255].includes(cell[p+3]));
      if(cell[p+3]===0)assert.equal(cell.readUInt32BE(p),0);
      else count++;
    }
    if(i<MATERIAL_ATLAS_IDS.length){
      assert.ok(count>100&&count<900,MATERIAL_ATLAS_IDS[i]);
      const hash=createHash('sha256').update(cell).digest('hex');
      assert.ok(!hashes.has(hash),'Duplicate graphic: '+MATERIAL_ATLAS_IDS[i]);
      hashes.add(hash);
    }else assert.equal(count,0,'unused cell');
  }
});
class MockNode{
  constructor(tag,text=''){this.tag=tag;this.textContent=text;this.attrs={};this.children=[];this.events={};}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,v){this.events[k]=v;}
  get text(){return this.textContent+this.children.map(n=>n.text).join('');}
  all(){return [this,...this.children.flatMap(n=>n.all())];}
}
function dom(t){
  const oldDoc=globalThis.document,oldNode=globalThis.Node;
  globalThis.Node=MockNode;
  globalThis.document={createElement:tag=>new MockNode(tag),createTextNode:text=>new MockNode('',String(text))};
  t.after(()=>{globalThis.document=oldDoc;globalThis.Node=oldNode;});
}
const icons=node=>node.all().map(n=>n.attrs['data-item-icon']).filter(Boolean);
test('renderer selects correct atlas cell, preserving all 45 original equipment and consumable sprite positions',t=>{
  dom(t);
  for(const [i,id] of MATERIAL_ATLAS_IDS.entries()){
    const node=id==='gold'?spriteIcon(id):materialIcon(data.materials.get(id),id);
    assert.equal(node.attrs['data-item-icon'],id);
    assert.equal(node.attrs['aria-hidden'],'true');
    assert.match(node.attrs.style,/material-icons\.png/);
    assert.ok(node.attrs.style.includes('background-size:'+width+'px '+height+'px'));
    assert.ok(node.attrs.style.endsWith('background-position:'+(-32*(i%MATERIAL_ICON_COLUMNS))+'px '+(-32*Math.floor(i/MATERIAL_ICON_COLUMNS))+'px;'),id);
  }
  for(const [i,id] of ITEM_SPRITES.entries()){
    const node=spriteIcon(id);assert.match(node.attrs.style,/item-icons\.png/);
    assert.ok(node.attrs.style.endsWith('background-position:'+(-32*(i%8))+'px '+(-32*Math.floor(i/8))+'px;'),id);
  }
});
test('all 123 site previews display exactly their two equipment, two imprint families and jewel; grades respect star band',t=>{
  dom(t);
  for(const site of data.worldRoutes.nodes.filter(n=>!n.pending)){
    const p=materialASite(site.id),grades=p.star<=4?1:p.star<=8?2:3;
    const expected=[...p.equip.map(([k])=>equipStone(k)),...p.imprint.flatMap(([k])=>Array.from({length:grades},(_,g)=>imprintStone(k,g))),jewelId(p.jewel)];
    assert.deepEqual(icons(stoneProfileView(data,site.id)),expected,site.id);
    assert.match(stoneProfileView(data,site.id).text,/70%.*30%/);
  }
});
test('adventure effect with sufficient or insufficient jewel stock displays matching jewel in slot and cost; first-clear icons are local',t=>{
  dom(t);
  const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  const game=createNewGame(data,defaultPartySpecs(data));
  const state={adventureSelection:[{key:'status_guard',target:'limit'}]};
  const jewel=jewelId('status:limit');
  for(const n of [0,20]){
    game.storage.materials[jewel]=n;
    const view=departureAdventureV4(data,{game},node,state,()=>{});
    const ids=icons(view.panel),p=materialASite(node.id);
    assert.ok(ids.filter(id=>id===jewel).length>=2);
    assert.ok(ids.includes(equipStone(p.equip[0][0])));
    assert.ok(ids.includes(imprintStone(p.imprint[0][0],0)));
    assert.equal(!!view.quote,n>0);
  }
});

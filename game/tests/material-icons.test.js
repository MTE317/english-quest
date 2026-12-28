import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MATERIAL_SPRITES, ITEM_SPRITES, materialIconKey, materialIcon, spriteIcon } from '../js/ui/item-icons.js';
import { materialASite, jewelId } from '../js/material-economy-a.js';
import { STONE_V3, equipStone, imprintStone, luckStone } from '../js/adventure-stones-v3.js';
import { starStoneId } from '../js/workshop-materials.js';
import { stoneProfileView } from '../js/ui/drop-refresh-catalog.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { departureAdventureV4 } from '../js/ui/adventure-effects-view.js';

const data=await loadLiveData();
test('the 164 live material IDs map to exactly five approved categories — no per-grade art',()=>{
  assert.equal(data.materials.size,164);
  const counts=new Map(MATERIAL_SPRITES.map(key=>[key,0]));
  for(const [id,def] of data.materials){
    const key=materialIconKey(def);
    assert.ok(counts.has(key),id);
    assert.equal(materialIconKey(null,id),key);
    counts.set(key,counts.get(key)+1);
  }
  assert.deepEqual([...counts.values()],[27,102,20,3,12]);
  for(const k of Object.keys(STONE_V3.equipNames))assert.equal(materialIconKey(equipStone(k)),'equipment-magic-stone');
  for(const k of Object.keys(STONE_V3.imprintNames))for(let g=0;g<3;g++)assert.equal(materialIconKey(imprintStone(k,g)),'imprint-stone');
  for(let g=0;g<3;g++)assert.equal(materialIconKey(luckStone(g)),'star-luck-crystal');
  for(let star=1;star<=12;star++)assert.equal(materialIconKey(starStoneId(star)),'enhancement-stone');
  assert.equal(materialIconKey(jewelId('bounty')),'adventure-jewel');
  assert.equal(materialIconKey('enhancement_stone_5'),'stone');
  assert.equal(materialIconKey('rarity_crystal_1'),'stone');
  assert.equal(materialIconKey('essence_fire_1'),'essence');
});

test('approved material atlas contains exactly five distinct 32px cells with binary alpha and zeroed transparent RGB',()=>{
  const png=readFileSync(new URL('../art/items/material-icons.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),160);assert.equal(png.readUInt32BE(20),32);
  assert.equal(png[24],8);assert.equal(png[25],6);
  const chunks=[];
  for(let pos=8;pos<png.length;){
    const n=png.readUInt32BE(pos);
    if(png.toString('ascii',pos+4,pos+8)==='IDAT')chunks.push(png.subarray(pos+8,pos+8+n));
    pos+=n+12;
  }
  const raw=inflateSync(Buffer.concat(chunks)),stride=160*4+1,rgba=Buffer.alloc(160*32*4);
  assert.equal(raw.length,32*stride);
  for(let y=0;y<32;y++){
    assert.equal(raw[y*stride],0);
    raw.copy(rgba,y*640,y*stride+1,(y+1)*stride);
  }
  assert.equal(createHash('sha256').update(rgba).digest('hex'),'ce13118ff100ff6ca43d50954b3f58bb6c14a2eba56203572648197381c25630');
  const hashes=new Set();
  for(let i=0;i<5;i++){
    const cell=Buffer.alloc(32*32*4);
    const colors=new Set();let opaque=0;
    for(let y=0;y<32;y++)rgba.copy(cell,y*128,y*640+i*128,y*640+(i+1)*128);
    for(let p=0;p<cell.length;p+=4){
      const a=cell[p+3];assert.ok(a===0||a===255);
      if(a===0)assert.equal(cell.readUInt32BE(p),0);
      else {opaque++;colors.add(cell.readUInt32BE(p));}
    }
    assert.ok(opaque>200&&opaque<900);
    assert.ok(colors.size<=32,'palette size '+i);
    // At least a one-pixel transparent border on every side.
    for(let j=0;j<32;j++)for(const p of [j*4,31*128+j*4,j*128,j*128+31*4])assert.equal(cell[p+3],0);
    const hash=createHash('sha256').update(cell).digest('hex');
    assert.ok(!hashes.has(hash));hashes.add(hash);
  }
});

class MockNode{
  constructor(tag,text=''){this.tag=tag;this.textContent=text;this.attrs={};this.children=[];this.events={};}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,v){this.events[k]=v;}
  replaceChildren(...nodes){this.children=nodes;}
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
test('rendering uses the correct shared atlas and coordinates while preserving every original item sprite',t=>{
  dom(t);
  for(const [i,key] of MATERIAL_SPRITES.entries()){
    const node=spriteIcon(key);assert.equal(node.attrs['data-item-icon'],key);
    assert.equal(node.attrs['aria-hidden'],'true');
    assert.match(node.attrs.style,/width:32px;height:32px/);
    assert.match(node.attrs.style,/material-icons\.png/);
    assert.ok(node.attrs.style.includes('background-size:160px 32px'));
    assert.ok(node.attrs.style.endsWith('background-position:'+(-32*i)+'px 0px;'));
  }
  for(const [id,def] of data.materials)assert.equal(materialIcon(def,id).attrs['data-item-icon'],materialIconKey(id));
  for(const [i,id] of ITEM_SPRITES.entries()){
    const node=spriteIcon(id);assert.match(node.attrs.style,/item-icons\.png/);
    assert.ok(node.attrs.style.endsWith('background-position:'+(-32*(i%8))+'px '+(-32*Math.floor(i/8))+'px;'),id);
  }
});
test('all 123 site previews use four distinct material family graphics and keep the actual material names and ratios',t=>{
  dom(t);
  const sites=data.worldRoutes.nodes.filter(n=>!n.pending);assert.equal(sites.length,123);
  for(const site of sites){
    const p=materialASite(site.id),v=stoneProfileView(data,site.id);
    assert.deepEqual(icons(v),[
      ...Array(1+p.equip.filter(([,w])=>w>0).length).fill('equipment-magic-stone'),
      ...Array(1+p.imprint.filter(([,w])=>w>0).length).fill('imprint-stone'),
      'adventure-jewel','star-luck-crystal',
    ],site.id);
    assert.equal(v.all().filter(n=>n.tag==='img').length,0,site.id);
    for(const [pairs,names,suffix,icon] of [[p.equip,STONE_V3.equipNames,'の魔石','equipment-magic-stone'],[p.imprint,STONE_V3.imprintNames,'の刻印石','imprint-stone']]){
      const sum=pairs.reduce((n,[,w])=>n+w,0);
      for(const [k,w] of pairs.filter(([,w])=>w>0)){
        const row=v.all().find(n=>n.attrs['data-material-family']===k);
        assert.ok(row.text.includes(names[k]+suffix),site.id);
        assert.deepEqual(icons(row),[icon],site.id+':'+k);
        assert.ok(Math.abs(row.all().find(n=>n.tag==='progress').attrs.value-100*w/sum)<1e-9,site.id);
      }
    }
    assert.ok(v.text.includes(data.materials.get(jewelId(p.jewel)).name));
  }
});
test('adventure selection and required payment show same family sprite, including insufficient stock; first clear names remain',t=>{
  dom(t);
  const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  const game=createNewGame(data,defaultPartySpecs(data)),state={adventureSelection:[{key:'status_guard',target:'limit'}]};
  for(const n of [0,20]){
    game.storage.materials[jewelId('status:limit')]=n;
    const view=departureAdventureV4(data,{game},node,state,()=>{});
    const ids=icons(view.panel);
    assert.equal(ids.filter(id=>id==='adventure-jewel').length,2);
    assert.ok(ids.includes('equipment-magic-stone'));
    assert.ok(ids.includes('imprint-stone'));
    assert.equal(!!view.quote,n>0);
  }
  game.cleared[node.id]=1;
  game.gold=1e6;
  const selection=[{key:'precise',target:{category:'weapon',kind:'sword'}},{key:'enchant',target:'STR',stone:imprintStone('warrior',2)},{key:'rarity',stone:luckStone(1)}];
  for(const stock of [{},{[equipStone('sword')]:1,[imprintStone('warrior',2)]:1,[luckStone(1)]:1}]){
    game.storage.materials=stock;
    const view=departureAdventureV4(data,{game},node,{adventureSelection:selection},()=>{});
    const ids=icons(view.panel);
    for(const key of MATERIAL_SPRITES.slice(0,4).filter(k=>k!=='adventure-jewel'))assert.equal(ids.filter(id=>id===key).length,2,key);
    assert.equal(!!view.quote,Object.keys(stock).length>0);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MATERIAL_SPRITES, MATERIAL_ATLAS_COLUMNS, MATERIAL_ATLAS_ROWS, ITEM_SPRITES, materialIconKey, materialIcon, spriteIcon } from '../js/ui/item-icons.js';
import { materialASite, jewelId } from '../js/material-economy-a.js';
import { STONE_V3, equipStone, imprintStone, luckStone } from '../js/adventure-stones-v3.js';
import { starStoneId } from '../js/workshop-materials.js';
import { stoneProfileView } from '../js/ui/drop-refresh-catalog.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { departureAdventureV4, effectMaterialSprite } from '../js/ui/adventure-effects-view.js';

const data=await loadLiveData();
const manifest=JSON.parse(readFileSync(new URL('../art/items/material-icons-manifest.json',import.meta.url)));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
test('all 164 live IDs map to the approved detailed artwork or unchanged enhancement stone',()=>{
  assert.equal(data.materials.size,164);
  assert.deepEqual(manifest.cells.map(c=>c.key),MATERIAL_SPRITES);
  assert.equal(manifest.cells.filter(c=>c.approvedId).length,85);
  assert.equal(manifest.cells.filter(c=>c.approvedId).flatMap(c=>c.materialIds).length,152);
  const mapped=new Map();
  for(const cell of manifest.cells)for(const id of cell.materialIds){
    assert.ok(!mapped.has(id),id);mapped.set(id,cell.key);
  }
  assert.equal(mapped.size,164);
  for(const [id,def] of data.materials){
    assert.equal(materialIconKey(def),mapped.get(id),id);
    assert.equal(materialIconKey(null,id),mapped.get(id),id);
  }
  for(const k of Object.keys(STONE_V3.equipNames))assert.equal(materialIconKey(equipStone(k)),equipStone(k));
  for(const k of Object.keys(STONE_V3.imprintNames))for(let g=0;g<3;g++)assert.equal(materialIconKey(imprintStone(k,g)),imprintStone(k,0).slice(0,-4));
  for(let g=0;g<3;g++)assert.equal(materialIconKey(luckStone(g)),luckStone(g));
  for(let star=1;star<=12;star++)assert.equal(materialIconKey(starStoneId(star)),'enhancement-stone');
  assert.equal(materialIconKey('equipment_stone_general'),'equipment-magic-stone');
  assert.equal(materialIconKey('enhancement_stone_5'),'stone');
  assert.equal(materialIconKey('rarity_crystal_1'),'stone');
  assert.equal(materialIconKey('essence_fire_1'),'essence');
});

test('all 85 approved sprites are pixel-identical, four previous cells retained, and atlas has transparent padding',()=>{
  const png=readFileSync(new URL('../art/items/material-icons.png',import.meta.url));
  const w=MATERIAL_ATLAS_COLUMNS*32,h=MATERIAL_ATLAS_ROWS*32;
  assert.equal(w,320);assert.equal(h,288);
  assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);
  assert.equal(png[24],8);assert.equal(png[25],6);
  const chunks=[];
  for(let pos=8;pos<png.length;){
    const n=png.readUInt32BE(pos);
    if(png.toString('ascii',pos+4,pos+8)==='IDAT')chunks.push(png.subarray(pos+8,pos+8+n));
    pos+=n+12;
  }
  const raw=inflateSync(Buffer.concat(chunks)),stride=w*4+1,rgba=Buffer.alloc(w*h*4);
  assert.equal(raw.length,h*stride);
  for(let y=0;y<h;y++){
    assert.equal(raw[y*stride],0);
    raw.copy(rgba,y*w*4,y*stride+1,(y+1)*stride);
  }
  assert.equal(hash(rgba),manifest.pixelSha256);
  assert.equal(hash(rgba),'4c2f0e6fefc1e3e340b5ae312d3b5de0608c8c258a7939ec9f783b749347e89c');
  const hashes=new Set();
  for(let i=0;i<MATERIAL_ATLAS_COLUMNS*MATERIAL_ATLAS_ROWS;i++){
    const cell=Buffer.alloc(32*32*4);let opaque=0;
    const x=i%MATERIAL_ATLAS_COLUMNS*32,y0=Math.floor(i/MATERIAL_ATLAS_COLUMNS)*32;
    for(let y=0;y<32;y++)rgba.copy(cell,y*128,((y0+y)*w+x)*4,((y0+y)*w+x+32)*4);
    if(i>=MATERIAL_SPRITES.length){assert.ok(cell.every(v=>v===0));continue;}
    for(let p=0;p<cell.length;p+=4){
      const a=cell[p+3];assert.ok(a===0||a===255);
      if(a===0)assert.equal(cell.readUInt32BE(p),0);
      else opaque++;
    }
    assert.ok(opaque>120&&opaque<900,MATERIAL_SPRITES[i]);
    for(let j=0;j<32;j++)for(const p of [j*4,31*128+j*4,j*128,j*128+31*4])assert.equal(cell[p+3],0);
    const fingerprint=hash(cell);
    assert.equal(fingerprint,manifest.cells[i].pixelSha256,MATERIAL_SPRITES[i]);
    assert.ok(!hashes.has(fingerprint));hashes.add(fingerprint);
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
test('公開版の魔石原石は等級別に表示し、触媒は既存アイコンを維持する',async t=>{
  dom(t);
  const live=await loadLiveData({fixedEquipmentPublicRelease:true});
  const atlas=readFileSync(new URL('../art/items/magic-cores.png',import.meta.url));
  assert.deepEqual([atlas.readUInt32BE(16),atlas.readUInt32BE(20)],[96,32]);
  for(const [index,id] of ['ms_core_low','ms_core_mid','ms_core_high'].entries()){
    const def=live.materials.get(id);
    assert.equal(materialIconKey(def),id);
    assert.equal(materialIconKey(null,id),id);
    const icon=materialIcon(def);
    assert.equal(icon.attrs['data-item-icon'],id);
    assert.ok(icon.attrs.style.includes('magic-cores.png'));
    assert.ok(icon.attrs.style.endsWith('background-position:'+(-32*index)+'px 0px;'));
  }
  assert.equal(materialIconKey('ms_catalyst_blade'),'equipment-magic-stone');
});
test('rendering uses the correct detailed atlas and coordinates while preserving every original item sprite',t=>{
  dom(t);
  for(const [i,key] of MATERIAL_SPRITES.entries()){
    const node=spriteIcon(key);assert.equal(node.attrs['data-item-icon'],key);
    assert.equal(node.attrs['aria-hidden'],'true');
    assert.match(node.attrs.style,/width:32px;height:32px/);
    assert.match(node.attrs.style,/material-icons\.png/);
    assert.ok(node.attrs.style.includes('background-size:320px 288px'));
    assert.ok(node.attrs.style.endsWith('background-position:'+(-32*(i%10))+'px '+(-32*Math.floor(i/10))+'px;'));
  }
  for(const [id,def] of data.materials)assert.equal(materialIcon(def,id).attrs['data-item-icon'],materialIconKey(id));
  for(const [i,id] of ITEM_SPRITES.entries()){
    const node=spriteIcon(id);assert.match(node.attrs.style,/item-icons\.png/);
    assert.ok(node.attrs.style.endsWith('background-position:'+(-32*(i%8))+'px '+(-32*Math.floor(i/8))+'px;'),id);
  }
});
test('all 123 site previews use generic headings and specific material graphics and keep the actual material names and ratios',t=>{
  dom(t);
  const sites=data.worldRoutes.nodes.filter(n=>!n.pending);assert.equal(sites.length,123);
  for(const site of sites){
    const p=materialASite(site.id),v=stoneProfileView(data,site.id);
    assert.deepEqual(icons(v),[
      'equipment-magic-stone',...p.equip.filter(([,w])=>w>0).sort((a,b)=>b[1]-a[1]).map(([k])=>materialIconKey(equipStone(k))),
      'imprint-stone',...p.imprint.filter(([,w])=>w>0).sort((a,b)=>b[1]-a[1]).map(([k])=>materialIconKey(imprintStone(k,0))),
      materialIconKey(jewelId(p.jewel)),'star-luck-crystal',
    ],site.id);
    assert.equal(v.all().filter(n=>n.tag==='img').length,0,site.id);
    for(const [pairs,names,suffix,icon] of [[p.equip,STONE_V3.equipNames,'の魔石',equipStone],[p.imprint,STONE_V3.imprintNames,'の刻印石',k=>imprintStone(k,0)]]){
      const sum=pairs.reduce((n,[,w])=>n+w,0);
      for(const [k,w] of pairs.filter(([,w])=>w>0)){
        const row=v.all().find(n=>n.attrs['data-material-family']===k);
        assert.ok(row.text.includes(names[k]+suffix),site.id);
        assert.deepEqual(icons(row),[materialIconKey(icon(k))],site.id+':'+k);
        assert.ok(Math.abs(row.all().find(n=>n.tag==='progress').attrs.value-100*w/sum)<1e-9,site.id);
      }
    }
    assert.ok(v.text.includes(data.materials.get(jewelId(p.jewel)).name));
  }
});
test('adventure selection and required payment show same specific sprite, including insufficient stock; first clear names remain',t=>{
  dom(t);
  const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  const game=createNewGame(data,defaultPartySpecs(data)),state={adventureSelection:[{key:'status_guard',target:'limit'}]};
  for(const n of [0,20]){
    game.storage.materials[jewelId('status:limit')]=n;
    const view=departureAdventureV4(data,{game},node,state,()=>{});
    const ids=icons(view.panel);
    assert.equal(ids.filter(id=>id===jewelId('status:limit')).length,2);
    assert.ok(ids.includes(materialIconKey(equipStone(materialASite(node.id).equip[0][0]))));
    assert.ok(ids.includes(materialIconKey(imprintStone(materialASite(node.id).imprint[0][0],0))));
    assert.equal(!!view.quote,n>0);
  }
  game.cleared[node.id]=1;
  game.gold=1e6;
  const selection=[{key:'precise',target:{category:'weapon',kind:'sword'}},{key:'enchant',target:'STR',stone:imprintStone('warrior',2)},{key:'rarity',stone:luckStone(1)}];
  for(const stock of [{},{[equipStone('sword')]:1,[imprintStone('warrior',2)]:1,[luckStone(1)]:1}]){
    game.storage.materials=stock;
    const view=departureAdventureV4(data,{game},node,{adventureSelection:selection},()=>{});
    const ids=icons(view.panel);
    for(const key of [equipStone('sword'),materialIconKey(imprintStone('warrior',2)),luckStone(1)])assert.equal(ids.filter(id=>id===key).length,2,key);
    assert.equal(!!view.quote,Object.keys(stock).length>0);
  }
});

test('effect icons resolve every valid target and crystal grade without changing the selection',()=>{
  for(const kind of Object.keys(STONE_V3.equipNames)){
    assert.equal(effectMaterialSprite({key:'precise',target:{kind}}),equipStone(kind));
  }
  for(const [target,family] of Object.entries(STONE_V3.targetFamily)){
    assert.equal(effectMaterialSprite({key:'enchant',target}),materialIconKey(imprintStone(family,0)));
  }
  for(let i=0;i<3;i++){
    assert.equal(effectMaterialSprite({key:'rarity',stone:luckStone(i)}),luckStone(i));
    assert.equal(effectMaterialSprite({key:'rarity'},luckStone(i)),luckStone(i));
  }
  assert.equal(effectMaterialSprite({key:'rarity'}),'star-luck-crystal');
  assert.equal(effectMaterialSprite({key:'precise'}),'equipment-magic-stone');
  for(const [id] of data.materials){
    if(!id.startsWith('adventure_jewel_'))continue;
    const family=id.slice('adventure_jewel_'.length);
    const [type,target]=family.split('_');
    const key=({off:'offense',ward:'element_guard',status:'status_guard',bounty:'bounty'})[type];
    assert.equal(effectMaterialSprite({key,...(target?{target}:{})}),id);
  }
});
test('automatic crystal choices display actual payable grade or all alternatives when unavailable',t=>{
  dom(t);
  const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  const game=createNewGame(data,defaultPartySpecs(data));game.cleared[node.id]=1;game.gold=1e6;
  const state={adventureSelection:[{key:'rarity'}]};
  const before=structuredClone(state);
  for(const g of [0,1,2]){
    game.storage.materials={[luckStone(g)]:1};
    const view=departureAdventureV4(data,{game},node,state,()=>{});
    assert.deepEqual(icons(view.panel),[luckStone(g),luckStone(g)]);
    assert.deepEqual(state,before);
  }
  game.storage.materials={};
  const view=departureAdventureV4(data,{game},node,state,()=>{});
  assert.deepEqual(icons(view.panel),['star-luck-crystal',...Array.from({length:3},(_,i)=>luckStone(i))]);
});

test('出発画面は等級別の初踏破個数と指定した賞金首を表示し、未遭遇名を伏せる',async t=>{
  dom(t);
  const live=await loadLiveData({fixedEquipmentPublicRelease:true});
  const game=createNewGame(live,defaultPartySpecs(live));
  game.gold=100000;game.storage.materials.adventure_jewel_bounty=3;
  for(const star of [1,5,9]){
    const node=live.worldRoutes.nodes.find(n=>!n.pending&&n.rank===star);
    const {panel}=departureAdventureV4(live,{game},node,{},()=>{});
    assert.ok(panel.text.includes('原石'+Math.ceil(star/4)+'個・刻印石2個'));
  }
  const node=live.worldRoutes.nodes.find(n=>n.bounties?.length===2),target=node.bounties[1].id;
  const draw=()=>departureAdventureV4(live,{game},node,{adventureSelection:[{key:'bounty',target}]},()=>{});
  assert.ok(draw().panel.text.includes('未遭遇の賞金首 2'));
  game.catalog.monsters=[target];
  assert.ok(draw().panel.text.includes(live.monsters.get(target).name));
  assert.equal(draw().quote.slots[0].target,target);
});

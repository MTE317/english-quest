import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../../sim/balance.mjs';
import { battleEnemyArt, enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('MAP3の賞金首4体を各7配置箇所で別々の48pxの透過画像に解決する', t => {
  const data=loadData({worldLayout:'map5'});
  const spriteIds=new Set(['barl','caelum','delgis','morla'].map(x=>'map3_bounty_'+x));
  const old=globalThis.document;
  t.after(()=>{ if (old==null) delete globalThis.document; else globalThis.document=old; });
  globalThis.document={createElement:tag=>({tag,attrs:{},children:[],events:{},setAttribute(k,v){this.attrs[k]=v;},
    append(child){this.children.push(child);},addEventListener(k,v){this.events[k]=v;}})};
  const files=new Map();
  let placements=0;
  for(const node of data.worldRoutes.nodes.filter(n=>n.region===3)) for(const {id} of node.bounties){
    placements++;
    assert.ok(spriteIds.has(id));
    assert.ok(node.habitat.some(h=>h.id===id));
    const source=enemySpriteUrl(node.id,id);
    assert.ok(source?.endsWith('/'+id+'.png'),source);
    assert.equal(enemySpriteUrl('world_a',id),undefined);
    const png=readFileSync(new URL(source));
    assert.equal(png.subarray(1,4).toString(),'PNG');
    assert.equal(png.readUInt32BE(16),48);
    assert.equal(png.readUInt32BE(20),48);
    assert.equal(png[25],6,'RGBA PNG');
    if (files.has(id)) assert.equal(source,files.get(id));
    files.set(id,source);
    const icon=data.monsters.get(id).icon;
    const wrapper=battleEnemyArt(node.id,{monsterId:id,icon});
    const [img]=wrapper.children;
    assert.equal(img.tag,'img');
    assert.equal(img.attrs.src,source);
    assert.equal(img.attrs.width,48);
    img.events.error();
    assert.equal(wrapper.textContent,icon);
  }
  assert.equal(placements,7);
  assert.deepEqual(new Set(files.keys()),spriteIds);
  assert.equal(new Set(files.values()).size,4);
});

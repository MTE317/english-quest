import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { battleEnemyArt, enemySpriteUrl, monsterSpriteUrl } from '../js/ui/enemy-sprite.js';

test('闘技場の新ボス5体は専用72px透過画像を持ち、廃止済み旧敵の参照は持たない', t => {
  const candidate = JSON.parse(readFileSync(new URL('../../docs/design/job-arena-v2-candidate.json', import.meta.url), 'utf8'));
  const ids = Array.from({length:5}, (_,i) => 'job_trial_v2_'+(i+1));
  assert.deepEqual(candidate.bosses.map(b => b.id), ids);
  const previous = globalThis.document;
  globalThis.document = {createElement: tag => ({
    tag, attrs: {}, listeners: {}, children: [],
    setAttribute(k,v) { this.attrs[k]=v; },
    addEventListener(k,v) { this.listeners[k]=v; },
    append(node) { this.children.push(node); },
  })};
  t.after(() => { if (previous===undefined) delete globalThis.document; else globalThis.document=previous; });
  for (const [i,id] of ids.entries()) {
    const url=enemySpriteUrl(undefined,id);
    assert.equal(url,monsterSpriteUrl(id),'図鑑・戦闘の一致');
    assert.equal(new URL(url).pathname.split('/').at(-1),id+'.png');
    const png=readFileSync(new URL(url));
    assert.deepEqual(png.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
    assert.equal(png.readUInt32BE(16),72);
    assert.equal(png.readUInt32BE(20),72);
    assert.equal(png.readUInt8(25),6,'RGBA PNG');
    const wrapper=battleEnemyArt(undefined,{monsterId:id,icon:'◆'});
    const img=wrapper.children[0];
    assert.equal(img.attrs.src,url);
    assert.equal(Number(img.attrs.width),72);
    assert.equal(Number(img.attrs.height),72);
    img.listeners.error();
    assert.equal(wrapper.textContent,'◆');
    const oldId='job_trial_'+(i+1);
    assert.equal(enemySpriteUrl(undefined,oldId),undefined);
    assert.equal(monsterSpriteUrl(oldId),undefined);
    assert.equal(existsSync(new URL('../assets/enemies/'+oldId+'.png',import.meta.url)),false);
  }
  assert.equal(enemySpriteUrl(undefined,'job_trial_v2_6'),undefined);
});

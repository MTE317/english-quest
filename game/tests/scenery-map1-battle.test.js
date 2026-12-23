import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expeditionBattleScene, expeditionScene } from '../js/ui/scenery.js';

const sources = JSON.parse(readFileSync(new URL('../../data/world_map1.json', import.meta.url)));
const map2 = JSON.parse(readFileSync(new URL('../../data/world_map2.json', import.meta.url)));
const map3 = JSON.parse(readFileSync(new URL('../../data/world_map3.json', import.meta.url)));
const map4 = JSON.parse(readFileSync(new URL('../../data/world_map4.json', import.meta.url)));
const map5 = JSON.parse(readFileSync(new URL('../../data/world_map5.json', import.meta.url)));
const css = readFileSync(new URL('../css/adventure.css', import.meta.url), 'utf8');
function webpSize(buf) {
  assert.equal(buf.toString('ascii',0,4),'RIFF');
  assert.equal(buf.toString('ascii',8,12),'WEBP');
  for(let offset=12;offset+8<=buf.length;) {
    const type=buf.toString('ascii',offset,offset+4), length=buf.readUInt32LE(offset+4), start=offset+8;
    if (type==='VP8L') {
      assert.equal(buf[start],0x2f);
      const packed=buf.readUInt32LE(start+1);
      return [(packed & 0x3fff)+1, ((packed >>> 14)&0x3fff)+1];
    }
    if (type==='VP8 ') return [buf.readUInt16LE(start+6)&0x3fff,buf.readUInt16LE(start+8)&0x3fff];
    offset=start + length + (length%2);
  }
  assert.fail('WebP画像データがない');
}

test('MAP1の9地点の戦闘背景はすべて固有で、320x180のWebPを表示する', () => {
  const unique = new Set();
  for (const {id} of sources.nodes) {
    const scene = expeditionBattleScene(id);
    const file = id.replaceAll('_','-')+'.webp';
    assert.equal(scene,id==='map1_grassland'?'grassland':id.replaceAll('_','-'));
    assert.ok(css.includes(`.scene-${scene} { --scene: url('../art/${file}'); }`));
    const buf=readFileSync(new URL('../art/'+file, import.meta.url));
    assert.deepEqual(webpSize(buf), [320,180],id);
    unique.add(createHash('sha256').update(buf).digest('hex'));
  }
  assert.equal(unique.size,9);
});

test('MAP2の全9地点に専用の320×180戦闘背景があり、既存MAP1と使い回さない', () => {
  assert.equal(map2.nodes.length,9);
  const unique = new Set(sources.nodes.map(({id}) =>
    createHash('sha256').update(readFileSync(new URL('../art/'+id.replaceAll('_','-')+'.webp', import.meta.url))).digest('hex')));
  for (const {id} of map2.nodes) {
    const scene = id.replaceAll('_','-');
    assert.equal(expeditionBattleScene(id),scene);
    assert.equal(expeditionBattleScene(id,true),'arena');
    assert.equal(expeditionScene(id),'wilds');
    assert.ok(css.includes(`.scene-${scene} { --scene: url('../art/${scene}.webp'); }`));
    const buf = readFileSync(new URL('../art/'+scene+'.webp', import.meta.url));
    assert.deepEqual(webpSize(buf),[320,180],id);
    const hash = createHash('sha256').update(buf).digest('hex');
    assert.ok(!unique.has(hash),id);
    unique.add(hash);
  }
});

test('MAP3〜5の全27地点で専用の320×180戦闘背景を選び、戦闘以外は変更しない', () => {
  for (const map of [map3,map4,map5]) assert.equal(map.nodes.length,9);
  const hashes = new Set([...sources.nodes,...map2.nodes].map(({id}) =>
    createHash('sha256').update(readFileSync(new URL('../art/'+id.replaceAll('_','-')+'.webp', import.meta.url))).digest('hex')));
  for (const {id} of [...map3.nodes,...map4.nodes,...map5.nodes]) {
    const scene=id.replaceAll('_','-');
    assert.equal(expeditionBattleScene(id),scene);
    assert.equal(expeditionBattleScene(id,true),'arena');
    assert.equal(expeditionScene(id),'wilds');
    assert.ok(css.includes(`.scene-${scene} { --scene: url('../art/${scene}.webp'); }`));
    const buf=readFileSync(new URL('../art/'+scene+'.webp', import.meta.url));
    assert.deepEqual(webpSize(buf),[320,180],id);
    const hash=createHash('sha256').update(buf).digest('hex');
    assert.ok(!hashes.has(hash),id);
    hashes.add(hash);
  }
});

test('旧ダンジョン、闘技場、戦闘外の風景は引き続き従来のもの', () => {
  assert.equal(expeditionBattleScene('region1_b'),'cavern');
  assert.equal(expeditionBattleScene('map1_castle',true),'arena');
  assert.equal(expeditionBattleScene('unknown'),'wilds');
  assert.equal(expeditionScene('map1_castle'),'temple');
  assert.equal(expeditionScene('map1_well'),'cavern');
  assert.equal(expeditionScene('map1_woods'),'wilds');
});

test('闘技場は専用の320×180背景を使い、同じ風景名の旧ダンジョンには適用しない', () => {
  assert.equal(expeditionBattleScene(undefined, 'arena'), 'arena');
  assert.equal(expeditionBattleScene('ruined_fort'), 'arena');
  assert.ok(css.includes(".scene-arena { --scene: url('../art/arena.webp'); }"));
  assert.ok(css.includes(`[data-page="challenge"] .scene-arena { --scene: url('../art/arena-pixel.webp'); }`));
  const art = readFileSync(new URL('../art/arena-pixel.webp', import.meta.url));
  assert.deepEqual(webpSize(art), [320, 180]);
});

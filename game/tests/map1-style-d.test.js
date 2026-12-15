import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { battleEnemyArt, enemySpriteUrl, monsterSpriteUrl } from '../js/ui/enemy-sprite.js';

const read = file => JSON.parse(readFileSync(new URL('../../data/'+file+'.json', import.meta.url),'utf8'));

test('MAP1の再設計と★1追加分を含めて全種が固有のD画像を使う', t => {
  const {nodes, enemies} = read('world_enemy_redesign');
  const {oldRoad, strongEncounters} = read('world_star1_encounters');
  const old = globalThis.document;
  globalThis.document = {createElement: () => ({
    attrs: {}, setAttribute(k,v) { this.attrs[k]=v; }, addEventListener() {}, append(img) { this.img=img; },
  })};
  t.after(()=>{ if (old === undefined) delete globalThis.document; else globalThis.document=old; });
  const checked = new Map();
  for (const [site, node] of Object.entries(nodes).filter(([site])=>site.startsWith('map1_'))) {
    const roster = site === 'map1_old_road'
      ? [...oldRoad.formations.flatMap(groups=>groups.flatMap(([,ids])=>ids)), oldRoad.boss.id]
      : [...node.sections.flatMap(s=>s.pool), ...Object.values(node.fixedBattles).flatMap(f=>f.enemies), ...node.bounties.map(b=>b.id)];
    const strong = strongEncounters[site]?.enemy.id;
    if (strong) roster.push(strong);
    for (const id of new Set(roster)) {
      const grade = id === oldRoad.boss.id ? 'regionalBoss' : id === strong ? 'strong' : enemies[id].grade;
      const size = ['normal','seasonal'].includes(grade) ? 48 : ['strong','midboss'].includes(grade) ? 64 : 72;
      const src = enemySpriteUrl(site,id);
      assert.equal(src,monsterSpriteUrl(id));
      assert.ok(new URL(src).pathname.endsWith('/'+id+'.png'),id);
      const png = readFileSync(new URL(src));
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[25]],[size,size,6],id);
      const {attrs} = battleEnemyArt(site,{monsterId:id}).img;
      assert.deepEqual([attrs.src,Number(attrs.width),Number(attrs.height)],[src,size,size],id);
      checked.set(id,png.toString('base64'));
    }
  }
  assert.equal(checked.size,62);
  assert.equal(new Set(checked.values()).size,62);
});

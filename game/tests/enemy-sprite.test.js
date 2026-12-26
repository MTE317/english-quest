import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { realGameData } from './helpers.js';
import { battleEnemyArt, enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('初期地域の通常敵とボスに、48pxの実在するスプライトを用意する', () => {
  for (const [dungeonId, ids] of Object.entries({
    region1_a: ['slime','nut_squirrel','pollen_bug','snow_hare'],
    region1_b: ['slime','cave_rat','cave_bat','m01_001'],
    region1_c: ['slime','nut_squirrel','poison_cap','prank_pixie','mushroom_soldier','glowmoss_sprite'],
    region1_d: ['wolf_pup','goblin','m01_002','cave_rat'],
    region1_e: ['skeleton','fort_bandit','poison_spider','wandering_armor','fire_lizard','dark_crow','ice_ghost','bog_zombie'],
    region1_f: ['slime','nut_squirrel','prank_pixie','pollen_bug','snow_hare','mushroom_soldier','m01_006','marsh_frog','mud_slime','wisp_dragonfly'],
    region1_g: ['skeleton','fort_bandit','stone_statue','paper_golem','rock_troll','stone_giant'],
  })) for (const id of ids) {
    const url = enemySpriteUrl(dungeonId,id);
    assert.ok(url);
    const file = readFileSync(new URL(url));
    assert.equal(file.subarray(1,4).toString(),'PNG');
    assert.equal(file.readUInt32BE(16),48);
    assert.equal(file.readUInt32BE(20),48);
  }
  assert.equal(enemySpriteUrl('region1_a','cave_bat'),undefined);
  assert.equal(enemySpriteUrl('world_a','slime'),undefined);
  assert.equal(enemySpriteUrl('region1_b','nut_squirrel'),undefined);
  assert.equal(enemySpriteUrl('blooming_hill','slime'),undefined);
  assert.equal(enemySpriteUrl('region1_b','goblin'),undefined);
  assert.equal(enemySpriteUrl('region1_e','skeleton'),enemySpriteUrl('region1_g','skeleton'));
  assert.equal(enemySpriteUrl('region1_d','stone_giant'),undefined);
  assert.equal(enemySpriteUrl('region1_b','cave_rat'),enemySpriteUrl('region1_d','cave_rat'));
});

test('画像のない敵または画像取得が失敗した場合は元の絵文字を表示する', t => {
  const createElement = tag => ({
    tag, attrs: {}, listeners: {}, children: [],
    setAttribute(k,v) { this.attrs[k]=v; },
    addEventListener(k,v) { this.listeners[k]=v; },
    append(node) { this.children.push(node); },
  });
  const prior = globalThis.document;
  globalThis.document = { createElement };
  t.after(() => {
    if (prior === undefined) delete globalThis.document;
    else globalThis.document = prior;
  });
  const withArt = battleEnemyArt('region1_a',{monsterId:'slime',icon:'🟢'});
  assert.equal(withArt.attrs['aria-hidden'],'true');
  assert.equal(withArt.children[0].attrs.alt,'');
  withArt.children[0].listeners.error();
  assert.equal(withArt.textContent,'🟢');
  assert.equal(battleEnemyArt('region1_a',{monsterId:'cave_bat',icon:'🦇'}).textContent,'🦇');
});

test('初期地域の通常敵とボスプールをすべてカバーする', () => {
  const config = JSON.parse(readFileSync(new URL('../../data/legacy/world_region1.json', import.meta.url), 'utf-8'));
  for (const node of config.nodes) {
    const id = node.id;
    for (const section of node.sections) {
      for (const monsterId of section.pool) {
        assert.ok(enemySpriteUrl(id, monsterId), id + ': ' + monsterId);
      }
    }
    if (node.bossId) assert.ok(enemySpriteUrl(id, node.bossId), id + ': ' + node.bossId);
  }
});

test('設計#257の全9地点・49種の出現候補に、規定サイズの画像がある', () => {
  const spec = JSON.parse(readFileSync(new URL('../../docs/specs/map1-encounters.json', import.meta.url), 'utf8'));
  const data = realGameData({world:'map1'});
  const checked = new Set();
  assert.equal(data.worldRoutes.nodes.length,9);
  assert.equal(spec.catalog.length,49);
  for (const n of data.worldRoutes.nodes) for (const {id} of n.habitat) {
    const url = enemySpriteUrl(n.id,id);
    assert.ok(url,`${n.id}: ${id} に画像がない`);
    checked.add(id);
    const png = readFileSync(new URL(url));
    const size = id === 'map1_castle_lord' || id.startsWith('map1_bounty_') ? 72
      : ['map1_well_keeper','map1_castle_mordred','map1_valley_ironboar'].includes(id) ? 64 : 48;
    assert.equal(png.readUInt32BE(16),size,id);
    assert.equal(png.readUInt32BE(20),size,id);
    assert.equal(png.subarray(1,4).toString(),'PNG');
  }
  assert.deepEqual(checked,new Set(spec.catalog.map(e=>e.id)));
  assert.equal(enemySpriteUrl('map1_valley','not_an_enemy'),undefined);
  assert.equal(enemySpriteUrl('region1_g','map1_well_keeper'),undefined);
});

test('MAP2の承認済みボス6戦を中ボス64px・地域ボス72pxで表示できる', () => {
  const data=realGameData({world:'map2'});
  const sizes=[];
  for (const node of data.worldRoutes.nodes.filter(node=>node.region===2)) for (const boss of Object.values(node.fixedBattles??{})) {
    const url=enemySpriteUrl(node.id,boss.boss);
    assert.ok(url,boss.boss);
    const png=readFileSync(new URL(url));
    const size=boss.label==='中ボス'?64:72;
    assert.equal(png.readUInt32BE(16),size,boss.boss);
    assert.equal(png.readUInt32BE(20),size,boss.boss);
    sizes.push(size);
  }
  assert.deepEqual(sizes.sort((a,b)=>a-b),[64,64,72,72,72,72]);
});

test('MAP2全9地点・37種の候補に画像があり、通常敵は48pxを維持する', () => {
  const data=realGameData({world:'map2'});
  const zones=data.worldRoutes.nodes.filter(n=>n.region===2);
  assert.equal(zones.length,9);
  assert.ok(zones.every(n=>!n.pending));
  const seen=new Set();
  for (const n of zones) {
    const bosses=Object.values(n.fixedBattles??{});
    const ids=new Set([...n.sections.flatMap(s=>s.pool),...bosses.flatMap(b=>b.enemies)]);
    for (const id of ids) {
      const url=enemySpriteUrl(n.id,id);
      assert.ok(url,`${n.name}/${id}`);
      const b=bosses.find(b=>b.boss===id);
      const size=b ? (b.label==='中ボス'?64:72) : 48;
      const png=readFileSync(new URL(url));
      assert.equal(png.readUInt32BE(16),size,id);
      assert.equal(png.readUInt32BE(20),size,id);
      seen.add(id);
    }
  }
  assert.equal(seen.size,37);
});

test('MAP2の賞金首4種が全5地点で別々の72px透過スプライトに解決される', t => {
  const data = realGameData({world:'map2'});
  const createElement = tag => ({
    tag, attrs: {}, children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener() {},
    append(child) { this.children.push(child); },
  });
  const prior = globalThis.document;
  globalThis.document = { createElement };
  t.after(() => {
    if (prior === undefined) delete globalThis.document;
    else globalThis.document = prior;
  });
  let placements = 0;
  const sprites = new Map();
  for (const node of data.worldRoutes.nodes.filter(n => n.region === 2)) for (const { id } of node.bounties) {
    placements++;
    const monster = data.monsters.get(id);
    assert.ok(node.habitat.some(h => h.id === id), id);
    const sprite = enemySpriteUrl(node.id, id);
    const png = readFileSync(new URL(sprite));
    assert.ok(new URL(sprite).pathname.endsWith('/' + id + '.png'), id);
    assert.equal(png.subarray(1,4).toString(),'PNG');
    assert.equal(png.readUInt32BE(16),72,id);
    assert.equal(png.readUInt32BE(20),72,id);
    assert.equal(png[25], 6, id + ' should use RGBA');
    if (sprites.has(id)) assert.equal(sprite, sprites.get(id), id);
    sprites.set(id, sprite);
    const [img] = battleEnemyArt(node.id,{monsterId:id,icon:monster.icon}).children;
    assert.equal(img.tag,'img');
    assert.equal(img.attrs.alt,'');
    assert.equal(img.attrs.src,sprite);
    assert.equal(img.attrs.width,72);
  }
  assert.equal(placements,5);
  assert.equal(new Set(sprites.values()).size,4);
});
